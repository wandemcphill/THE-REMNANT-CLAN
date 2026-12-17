# Build, Export & Production Release Checklist

## 1. Export Presets (`export_presets.cfg`)
Four repeatable presets are pre-configured without any embedded secrets or signing passwords:
- **Android APK (Testing)**: `builds/android/trc_raffle_platform.apk` (`arm64-v8a`)
- **Android AAB (Play Store)**: `builds/android/trc_raffle_platform.aab` (`arm64-v8a`)
- **Linux Desktop**: `builds/desktop/linux/trc_raffle_platform.x86_64`
- **Windows Desktop**: `builds/desktop/windows/trc_raffle_platform.exe`

### Outstanding External Configuration (Required Before Store Release)
- Configure production HTTPS API base URLs in CI/CD build variables (never commit service-role keys or private signing keys).
- Provide Android release keystore path, alias, and password via secure CI environment variables.
- Connect the live TRC backend authentication, ledger, verification, and settlement endpoints behind `NetworkManager`.
- Connect a production crash-reporting/APM service to `ErrorHandler.error_logged` if desired (no external service is currently connected).

## 2. Production Release Checklist
- [ ] Clean Godot 4 project import (`pf-godot-import`) with zero missing references
- [ ] All automated unit, integration, and presentation tests pass (`tests/`)
- [ ] All 7 daily draws display correct denominations (100 to 10,000 TRC) and WAT schedules
- [ ] Entry Balance (non-withdrawable + manual 5 TRC daily claim) strictly separated from Withdrawable Prize Balance
- [ ] 3D Broadcast Studio, 3D Wheel, 3D Host, and 10 virtual cameras verified on Low/Medium/High/Ultra quality
- [ ] 3D Wheel confirmed deterministic against backend-supplied `winnerIndex` and identical across replays
- [ ] Verification Pending / Verified / Settlement Pending / Prize Credited states clearly distinguished
- [ ] Network offline & transaction timeout reconciliation verified without duplicate charges
- [ ] No PII or credentials written to client logs (`ErrorHandler`)
- [ ] Android APK/AAB signed via CI secrets and smoke-tested on physical Android phone & tablet
