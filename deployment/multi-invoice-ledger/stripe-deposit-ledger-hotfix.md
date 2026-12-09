# Stripe deposit ledger hotfix

The live accounting project's `Code.gs` contains an importer from `stripe_invoices` into `deposits`. Deploy this overlay by replacing the existing `syncUnrecordedStripeDepositsUnlocked_` function with the contents of [stripe-deposit-ledger-hotfix.gs](stripe-deposit-ledger-hotfix.gs). Do not import it as a second, competing definition and do not replace the rest of `Code.gs`.

The importer maps a confirmed tour deposit to the existing `Reservation Deposit` dropdown label, uses the Stripe intent as its identity, and retries a recoverable partial row in place. An individual rejected row does not stop subsequent paid deposits. Historical posted rows and the invoice/expense logic are not modified by this overlay.

Run `node --test tests/deposit-ledger-recovery.test.mjs` locally. After the Apps Script project is saved, use `syncStripeDepositsOnly` to replay staging without running invoice or expense writes. Run it again and check for zero created, repaired, and failed. Check the next scheduled invoice sync and verify the ledger with exact payment-intent IDs. Do not clear any partial rows until they have been backed up and checked for additional data.

The live patch was applied December 9, 2026. The first replay repaired one row and created one, with no errors; the second replay had no writes. The incomplete copies were backed up before being cleared; no Stripe charges, refunds, or invoice sends were made.
