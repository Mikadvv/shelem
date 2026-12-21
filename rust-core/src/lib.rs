//! Deterministic Shelem card game core engine with C-ABI exports for Android React Native (JNI / JSI).

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u8)]
pub enum Suit {
    Hearts = 0,
    Spades = 1,
    Diamonds = 2,
    Clubs = 3,
    Joker = 4,
}

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u8)]
pub enum Rank {
    Two = 2,
    Three = 3,
    Four = 4,
    Five = 5,
    Six = 6,
    Seven = 7,
    Eight = 8,
    Nine = 9,
    Ten = 10,
    Jack = 11,
    Queen = 12,
    King = 13,
    Ace = 14,
    JokerBlack = 15,
    JokerRed = 16,
}

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(C)]
pub struct Card {
    pub suit: u8,
    pub rank: u8,
}

/// Official Shelem card points (5=5, 10=10, A=10, Black Joker=15, Red Joker=20).
#[no_mangle]
pub extern "C" fn shelem_card_points(rank: u8) -> i32 {
    match rank {
        5 => 5,
        10 | 14 => 10,
        15 => 15,
        16 => 20,
        _ => 0,
    }
}

/// XP required to complete `level`: Level 1 = 100; each subsequent level increases by +10% floored.
#[no_mangle]
pub extern "C" fn shelem_xp_required_for_level(level: i32) -> i32 {
    let safe_level = if level < 1 { 1 } else { level };
    let mut req: i64 = 100;
    for _ in 1..safe_level {
        req = (req * 110) / 100;
    }
    req as i32
}

/// Returns trick winner seat (0..3) given 4 played cards, the trump suit (0..3), and joker mode.
/// # Safety
/// Caller must pass valid pointers to `seats` and `cards` arrays of length `len` (1..=4).
#[no_mangle]
pub unsafe extern "C" fn shelem_trick_winner(
    seats: *const i32,
    cards: *const Card,
    len: usize,
    trump_suit: u8,
    joker_mode: bool,
) -> i32 {
    if seats.is_null() || cards.is_null() || len == 0 {
        return 0;
    }
    let seats_slice = core::slice::from_raw_parts(seats, len);
    let cards_slice = core::slice::from_raw_parts(cards, len);

    let lead_suit = cards_slice[0].suit;
    let mut best_idx = 0usize;
    let mut best_score = card_strength(cards_slice[0], lead_suit, trump_suit, joker_mode);

    for i in 1..len {
        let sc = card_strength(cards_slice[i], lead_suit, trump_suit, joker_mode);
        if sc > best_score {
            best_score = sc;
            best_idx = i;
        }
    }
    seats_slice[best_idx]
}

fn card_strength(card: Card, lead_suit: u8, trump_suit: u8, joker_mode: bool) -> i32 {
    if joker_mode && card.suit == Suit::Joker as u8 {
        return match card.rank {
            16 => 1000, // Red Joker highest
            15 => 900,  // Black Joker second
            _ => 850,
        };
    }
    if card.suit == trump_suit {
        return 500 + card.rank as i32;
    }
    if card.suit == lead_suit {
        return 100 + card.rank as i32;
    }
    0
}

/// Returns total target score for an official table tier (joker mode always higher).
#[no_mangle]
pub extern "C" fn shelem_table_target_score(tier_index: i32, joker_mode: bool) -> i32 {
    match (tier_index, joker_mode) {
        (0, true) => 400,
        (0, false) => 300,
        (1, true) => 650,
        (1, false) => 500,
        (2, true) => 900,
        (2, false) => 700,
        (3, true) => 1100,
        (3, false) => 900,
        (4, true) => 1200,
        (4, false) => 1000,
        (_, true) => 700,
        (_, false) => 500,
    }
}

/// Computes whether a bidding team achieved Shelem (all tricks won / full hand score).
#[no_mangle]
pub extern "C" fn shelem_is_full_shelem(tricks_won: i32, total_tricks: i32) -> bool {
    total_tricks > 0 && tricks_won >= total_tricks
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_xp_curve() {
        assert_eq!(shelem_xp_required_for_level(1), 100);
        assert_eq!(shelem_xp_required_for_level(2), 110);
        assert_eq!(shelem_xp_required_for_level(3), 121);
        assert_eq!(shelem_xp_required_for_level(4), 133);
    }

    #[test]
    fn test_card_points() {
        assert_eq!(shelem_card_points(5), 5);
        assert_eq!(shelem_card_points(10), 10);
        assert_eq!(shelem_card_points(14), 10);
        assert_eq!(shelem_card_points(15), 15);
        assert_eq!(shelem_card_points(16), 20);
        assert_eq!(shelem_card_points(9), 0);
    }

    #[test]
    fn test_trick_winner_with_joker() {
        let seats = [0, 1, 2, 3];
        let cards = [
            Card { suit: Suit::Hearts as u8, rank: 14 },
            Card { suit: Suit::Spades as u8, rank: 2 },
            Card { suit: Suit::Joker as u8, rank: 16 },
            Card { suit: Suit::Joker as u8, rank: 15 },
        ];
        let winner = unsafe { shelem_trick_winner(seats.as_ptr(), cards.as_ptr(), 4, Suit::Spades as u8, true) };
        assert_eq!(winner, 2);
    }
}
