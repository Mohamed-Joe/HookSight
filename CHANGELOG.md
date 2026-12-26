# Changelog

## 1.1.0

- Test my app: sends a captured webhook to your application correctly signed, then forged, altered, unsigned and (Stripe) expired, and says what to fix.
- Save as CI test: download the case as a file and run it with `hooksight audit`. The signing secret is never stored in it.

## 1.0.0

- Clear messages for a busy port, an unwritable save file and a failed forward.

- First release: capture, live dashboard, signature verification, replay, forwarding, saving.
