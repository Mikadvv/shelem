import { matchPhoneContactsOnServer } from './apiClient';

/**
 * Contacts Sync (Browser Contacts Picker API + Server Phone Match) and Referral Link Service
 */
export interface PhoneContact {
  id: string;
  name: string;
  phone: string;
  isRegistered: boolean;
  avatarSeed?: string;
  userHandle?: string;
  userLevel?: number;
}

export const INITIAL_DEVICE_CONTACTS: PhoneContact[] = [];

/** Native Android bridge exposed by the Shell APK (window.ShelemNative). */
interface ShelemNativeBridge {
  getPlatform?: () => string;
  hasContactsPermission?: () => boolean;
  requestContactsPermission?: () => void;
  getContacts?: () => string;
}

declare global {
  interface Window {
    ShelemNative?: ShelemNativeBridge;
  }
}

export function hasNativeContactsBridge(): boolean {
  return typeof window !== 'undefined' && Boolean(window.ShelemNative?.getContacts);
}

export function nativeContactsGranted(): boolean {
  const b = window.ShelemNative;
  if (!b?.hasContactsPermission) return true;
  try {
    return Boolean(b.hasContactsPermission());
  } catch {
    return false;
  }
}

export function requestNativeContactsPermission(): void {
  try {
    window.ShelemNative?.requestContactsPermission?.();
  } catch {
    // ignore
  }
}

/** Reads the phone contacts through the Android bridge, normalized for the server. */
export function readNativeContacts(): PhoneContact[] {
  try {
    const raw = window.ShelemNative?.getContacts?.();
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<{ id?: string; name?: string; phone?: string }>;
    if (!Array.isArray(parsed)) return [];
    const out: PhoneContact[] = [];
    const seen = new Set<string>();
    parsed.forEach((item, idx) => {
      const phone = normalizePhone(item.phone || '');
      if (phone.length < 7) return;
      if (seen.has(phone)) return;
      seen.add(phone);
      out.push({
        id: item.id || `native_${Date.now()}_${idx}`,
        name: (item.name || 'مخاطب گوشی').trim(),
        phone,
        isRegistered: false,
      });
    });
    return out;
  } catch {
    return [];
  }
}

export function normalizePhone(raw: string): string {
  let digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+98')) digits = '0' + digits.slice(3);
  if (digits.startsWith('0098')) digits = '0' + digits.slice(4);
  return digits;
}

/**
 * Syncs the device contacts and matches them against registered accounts.
 * In the Android shell the full device contact list is read through the native
 * bridge (READ_CONTACTS); in a plain browser the Contact Picker API is used.
 */
export async function pickAndSyncDeviceContacts(existingContacts: PhoneContact[]): Promise<{
  contacts: PhoneContact[];
  usedNativePicker: boolean;
  needsPermission?: boolean;
}> {
  let baseList = [...existingContacts];
  let usedNativePicker = false;

  if (hasNativeContactsBridge()) {
    if (!nativeContactsGranted()) {
      requestNativeContactsPermission();
      return { contacts: baseList, usedNativePicker: false, needsPermission: true };
    }
    const native = readNativeContacts();
    if (native.length > 0) {
      usedNativePicker = true;
      const seenPhones = new Set(native.map((c) => c.phone));
      baseList = [...native, ...existingContacts.filter((c) => !seenPhones.has(normalizePhone(c.phone)))];
    }
  }

  const nav = navigator as Navigator & {
    contacts?: {
      select?: (
        properties: string[],
        options?: { multiple?: boolean }
      ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
    };
  };

  if (!usedNativePicker && nav.contacts && typeof nav.contacts.select === 'function') {
    try {
      const picked = await nav.contacts.select(['name', 'tel'], { multiple: true });
      if (Array.isArray(picked) && picked.length > 0) {
        usedNativePicker = true;
        const pickedMapped: PhoneContact[] = picked
          .map((item, idx) => ({
            id: `native_${Date.now()}_${idx}`,
            name: (item.name?.[0] || 'مخاطب گوشی').trim(),
            phone: normalizePhone(item.tel?.[0] || ''),
            isRegistered: false,
          }))
          .filter((c) => c.phone.length >= 7);

        const seenPhones = new Set(pickedMapped.map((c) => c.phone));
        baseList = [
          ...pickedMapped,
          ...existingContacts.filter((c) => !seenPhones.has(normalizePhone(c.phone))),
        ];
      }
    } catch {
      // User dismissed picker or device blocked access; fall through to server check on existing contacts
    }
  }

  try {
    const res = await matchPhoneContactsOnServer(
      baseList.map((c) => ({ id: c.id, name: c.name, phone: c.phone }))
    );
    // Remember the matched registered contacts so the waiting room can offer
    // "invite from my phone contacts" without re-reading the address book.
    try {
      const matched = res.contacts
        .filter((c) => c.isRegistered && c.userHandle)
        .map((c) => ({ name: c.name, userHandle: c.userHandle, phone: c.phone }));
      localStorage.setItem('shelem_matched_contacts', JSON.stringify(matched.slice(0, 100)));
    } catch {
      // ignore storage errors
    }
    return { contacts: res.contacts, usedNativePicker };
  } catch {
    return { contacts: baseList, usedNativePicker };
  }
}

export function generateInviteLink(inviteCode: string): string {
  const base = window.location.origin;
  return `${base}/?ref=${encodeURIComponent(inviteCode)}`;
}
