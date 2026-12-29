# Stamilevo: Finance
*Your money, in balance.*
A private, local-first mobile web app for expenses, income, accounts, recurring bills and pay-cycle budgeting.

## Run
No account or build tooling required. Use a static HTTP server; do not open index.html directly, because the app uses ES modules.
```sh
python3 -m http.server 4173
```
Open the local server in a browser. The app is also available at https://salimek.github.io/Stamilevo-Finance/. If installed as a home-screen app from an HTTPS origin, the application shell can work offline. Records are stored in the browser/device, not the repository. Export and verify regular backups. A new device or cleared browser data needs a restore.

## Legal documents
The dedicated License & Legal screen provides the full terms, an offline PDF reader and a local acknowledgement receipt. The canonical documents are in legal/ and the generated package is assets/Stamilevo-Finance-Legal-Package.pdf. To regenerate it, run python scripts/build-legal.py with reportlab, pymupdf and Pillow installed. Existing version 1.0 acknowledgements remain valid.

## Scope
The app records actual transactions entered by the user; no bank access or automatic bank confirmation is claimed. Automatic recurring charges appear as scheduled and require verification. Transferred principal is excluded from spending and income. Historical USD/LBP exchange values are fixed per posting. Demo mode is isolated from real data. No real personal financial data is in the source.

The internal storage keys, backup format identifier, reminder event UIDs and service-worker cache family deliberately retain compatibility with earlier releases. App name changes do not change existing ledger records, license acknowledgements or backup validity. Home-screen shortcuts for the former repository URL should be replaced after confirming the new URL works.

Tests: `npm test` (Node.js 20+). Third-party typography is bundled under respective SIL Open Font Licenses in fonts/. All other application code and original design are proprietary, copyright Salim El Khoury.
