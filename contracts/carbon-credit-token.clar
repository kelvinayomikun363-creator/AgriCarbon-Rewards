;; CarbonCreditToken.clar
;; Sophisticated fungible token contract for carbon credits on Stacks blockchain
;; Implements SIP-010 trait with additional features for carbon credit management
;; Features: Admin controls, multi-minter support, metadata per mint, pausing, burning with reason,
;;           mint records, retirement tracking, basic compliance, batch operations

(use-trait ft-trait .sip-010-trait.fungible-token)

;; Constants
(define-constant CONTRACT_OWNER tx-sender)
(define-constant MAX_SUPPLY u1000000000) ;; Maximum total supply
(define-constant MAX_METADATA_LEN u500) ;; Max length for metadata
(define-constant ERR_UNAUTHORIZED (err u100))
(define-constant ERR_PAUSED (err u101))
(define-constant ERR_INVALID_AMOUNT (err u102))
(define-constant ERR_INVALID_RECIPIENT (err u103))
(define-constant ERR_INVALID_MINTER (err u104))
(define-constant ERR_ALREADY_REGISTERED (err u105))
(define-constant ERR_METADATA_TOO_LONG (err u106))
(define-constant ERR_SUPPLY_EXCEEDED (err u107))
(define-constant ERR_INVALID_REASON (err u108))
(define-constant ERR_BLACKLISTED (err u109))
(define-constant ERR_BATCH_LIMIT_EXCEEDED (err u110))

;; Fungible Token Definition
(define-fungible-token carbon-credit MAX_SUPPLY)

;; Data Variables
(define-data-var admin principal CONTRACT_OWNER)
(define-data-var paused boolfalse)
(define-data-var total-minted uint u0)
(define-data-var mint-counter uint u0)

;; Data Maps
(define-map balances principal uint)
(define-map minters principal bool)
(define-map blacklisted principal bool)
(define-map mint-records
  { mint-id: uint }
  {
    minter: principal,
    recipient: principal,
    amount: uint,
    metadata: (string-utf8 500),
    timestamp: uint
  }
)
(define-map retirement-records
  { retirement-id: uint }
  {
    owner: principal,
    amount: uint,
    reason: (string-utf8 200),
    timestamp: uint
  }
)
(define-map compliance-levels
  { minter: principal }
  { level: uint, last-checked: uint }
)

;; Private Functions
(define-private (is-admin (caller principal))
  (is-eq caller (var-get admin))
)

(define-private (is-minter (caller principal))
  (default-to false (map-get? minters caller))
)

(define-private (is-not-blacklisted (account principal))
  (not (default-to false (map-get? blacklisted account)))
)

(define-private (update-balance (account principal) (delta int))
  (let ((current (get-balance account)))
    (if (>= (+ current delta) 0)
        (map-set balances account (to-uint (+ current delta)))
        false
    )
  )
)

;; Public Functions - Admin Controls
(define-public (set-admin (new-admin principal))
  (begin
    (asserts! (is-admin tx-sender) ERR_UNAUTHORIZED)
    (var-set admin new-admin)
    (ok true)
  )
)

(define-public (pause-contract)
  (begin
    (asserts! (is-admin tx-sender) ERR_UNAUTHORIZED)
    (var-set paused true)
    (ok true)
  )
)

(define-public (unpause-contract)
  (begin
    (asserts! (is-admin tx-sender) ERR_UNAUTHORIZED)
    (var-set paused false)
    (ok true)
  )
)

(define-public (add-minter (minter principal) (level uint))
  (begin
    (asserts! (is-admin tx-sender) ERR_UNAUTHORIZED)
    (asserts! (not (is-minter minter)) ERR_ALREADY_REGISTERED)
    (map-set minters minter true)
    (map-set compliance-levels {minter: minter} {level: level, last-checked: block-height})
    (ok true)
  )
)

(define-public (remove-minter (minter principal))
  (begin
    (asserts! (is-admin tx-sender) ERR_UNAUTHORIZED)
    (map-set minters minter false)
    (ok true)
  )
)

(define-public (blacklist-account (account principal))
  (begin
    (asserts! (is-admin tx-sender) ERR_UNAUTHORIZED)
    (map-set blacklisted account true)
    (ok true)
  )
)

(define-public (unblacklist-account (account principal))
  (begin
    (asserts! (is-admin tx-sender) ERR_UNAUTHORIZED)
    (map-set blacklisted account false)
    (ok true)
  )
)

;; Public Functions - Minting
(define-public (mint (amount uint) (recipient principal) (metadata (string-utf8 500)))
  (let
    (
      (current-supply (ft-get-supply carbon-credit))
      (new-supply (+ current-supply amount))
    )
    (asserts! (not (var-get paused)) ERR_PAUSED)
    (asserts! (is-minter tx-sender) ERR_INVALID_MINTER)
    (asserts! (> amount u0) ERR_INVALID_AMOUNT)
    (asserts! (is-not-blacklisted recipient) ERR_BLACKLISTED)
    (asserts! (<= (len metadata) MAX_METADATA_LEN) ERR_METADATA_TOO_LONG)
    (asserts! (<= new-supply MAX_SUPPLY) ERR_SUPPLY_EXCEEDED)
    (try! (ft-mint? carbon-credit amount recipient))
    (let ((mint-id (+ (var-get mint-counter) u1)))
      (map-set mint-records {mint-id: mint-id}
        {
          minter: tx-sender,
          recipient: recipient,
          amount: amount,
          metadata: metadata,
          timestamp: block-height
        }
      )
      (var-set mint-counter mint-id)
    )
    (print { event: "mint", amount: amount, recipient: recipient, metadata: metadata })
    (ok true)
  )
)

(define-public (batch-mint (recipients (list 10 {recipient: principal, amount: uint, metadata: (string-utf8 500)})))
  (fold batch-mint-iter recipients (ok u0))
)

(define-private (batch-mint-iter (entry {recipient: principal, amount: uint, metadata: (string-utf8 500)}) (prev (response uint uint)))
  (match prev
    total (mint (get amount entry) (get recipient entry) (get metadata entry))
    error (err error)
  )
)

;; Public Functions - Transfer (SIP-010)
(define-public (transfer (amount uint) (sender principal) (recipient principal) (memo (optional (buff 34))))
  (begin
    (asserts! (not (var-get paused)) ERR_PAUSED)
    (asserts! (is-eq tx-sender sender) ERR_UNAUTHORIZED)
    (asserts! (> amount u0) ERR_INVALID_AMOUNT)
    (asserts! (is-not-blacklisted recipient) ERR_BLACKLISTED)
    (try! (ft-transfer? carbon-credit amount sender recipient))
    (print { event: "transfer", amount: amount, sender: sender, recipient: recipient, memo: memo })
    (ok true)
  )
)

;; Public Functions - Burning/Retirement
(define-public (burn (amount uint))
  (begin
    (asserts! (not (var-get paused)) ERR_PAUSED)
    (asserts! (> amount u0) ERR_INVALID_AMOUNT)
    (try! (ft-burn? carbon-credit amount tx-sender))
    (print { event: "burn", amount: amount, owner: tx-sender })
    (ok true)
  )
)

(define-public (retire (amount uint) (reason (string-utf8 200)))
  (let ((retirement-id (+ (var-get mint-counter) u1))) ;; Reuse counter for simplicity
    (asserts! (not (var-get paused)) ERR_PAUSED)
    (asserts! (> amount u0) ERR_INVALID_AMOUNT)
    (asserts! (> (len reason) u0) ERR_INVALID_REASON)
    (try! (ft-burn? carbon-credit amount tx-sender))
    (map-set retirement-records {retirement-id: retirement-id}
      {
        owner: tx-sender,
        amount: amount,
        reason: reason,
        timestamp: block-height
      }
    )
    (print { event: "retire", amount: amount, owner: tx-sender, reason: reason })
    (ok true)
  )
)

;; Read-Only Functions - SIP-010
(define-read-only (get-name)
  (ok "CarbonCredit")
)

(define-read-only (get-symbol)
  (ok "CC")
)

(define-read-only (get-decimals)
  (ok u0)
)

(define-read-only (get-balance (account principal))
  (ok (ft-get-balance carbon-credit account))
)

(define-read-only (get-total-supply)
  (ok (ft-get-supply carbon-credit))
)

(define-read-only (get-token-uri)
  (ok (some u"https://example.com/carbon-credit-metadata.json"))
)

;; Additional Read-Only
(define-read-only (is-paused)
  (var-get paused)
)

(define-read-only (get-mint-record (mint-id uint))
  (map-get? mint-records {mint-id: mint-id})
)

(define-read-only (get-retirement-record (retirement-id uint))
  (map-get? retirement-records {retirement-id: retirement-id})
)

(define-read-only (get-compliance-level (minter principal))
  (map-get? compliance-levels {minter: minter})
)

(define-read-only (is-account-blacklisted (account principal))
  (default-to false (map-get? blacklisted account))
)