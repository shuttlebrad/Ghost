# Ghost Core translation facade

This directory owns the publication translator and its locale-change wiring.
The translation engine and the locale catalogues stay in `packages/i18n/`.

It lives in `shared/` beside the settings cache and labs because, like them, it
is Ghost-specific configured state that the rest of the server reads. Its
eventual owner is the same as theirs, whatever the settings module becomes.

## Contracts

- The exports are `init`, `handleLocaleEdited`, `t`, `dir` and `changeLanguage`. No instance, reset
  or shutdown is exposed.
- `t`, `dir` and `changeLanguage` delegate to the current translator and assert
  that one exists. They can be destructured and kept before `init`; calling them
  before it throws.
- Boot calls `init()` once, after settings are ready and before the
  frontend services, and registers `handleLocaleEdited` on `SettingsEditedEvent`
  (filtered to `locale`) in `registerInInitCore`. It reads the locale from the
  settings cache, falling back to `en`, and creates a `ghost` namespace translator.
- A repeated `init` replaces the translator. A kept `t` or `dir` follows the replacement.
- `changeLanguage` resolves to the library's own translator, bound to that
  instance. Unlike the exported `t`, it does not follow a later `init`.
- The locale listener neither catches errors nor awaits `changeLanguage`.
  Settings edits reach it through the model event layer, after the transaction
  commits.
- Email-service, member welcome emails and the theme engine build their own
  translators. Changing this one does not change them.

Still untested: a persisted settings edit reaching the listener end to end,
failures after the translator is published, and listener counts across a
same-process stop and reboot. The full audit from before the move is in the
[service inventory at that revision](https://github.com/TryGhost/Ghost/tree/707fc5e5ac73882415089c2c61765eb30756e522/ghost/core/server/services/service-inventory.yaml#L4650).

## Tests

From `ghost/`, run the facade and translation-consumer tests:

```sh
pnpm exec vitest run \
  test/unit/shared/i18n.test.ts \
  test/unit/boot/init-core.test.ts \
  test/unit/server/services/comments/comments-service-emails.test.js \
  test/unit/server/services/stripe/stripe-api.test.js \
  test/unit/server/services/members/members-api/services/payments-service.test.js \
  test/unit/server/web/gift-preview/controller.test.js
```
