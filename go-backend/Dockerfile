FROM golang:1.23-alpine AS builder
WORKDIR /app
COPY go.mod ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -o /shelem-api ./cmd/server

FROM alpine:3.21
RUN adduser -D -H -s /sbin/nologin appuser
USER appuser
COPY --from=builder /shelem-api /usr/local/bin/shelem-api
EXPOSE 8080
CMD ["/usr/local/bin/shelem-api"]
