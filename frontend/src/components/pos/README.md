# POS Billing Interface

A touch-friendly, keyboard-first Point of Sale (POS) billing terminal built with Next.js, React, and Tailwind CSS.

## Folder Structure

```text
frontend/src/
├── app/pos/page.tsx                  # Main single-screen POS terminal & state orchestration
├── services/pos/
│   ├── types.ts                      # Domain models (Product, Customer, CartItem, Bill, Shift, Settings)
│   ├── default-settings.ts           # Empty, user-configurable receipt defaults
│   ├── calculations.ts               # Line/bill discount, GST tax, and nearest-rupee round-off math
│   ├── hardware.ts                   # Web Audio beep + thermal printer & cash drawer integration stubs
│   └── pos.service.ts                # Backend-backed products, customers, checkout and returns; local UI-only shift/settings state
└── components/pos/
    ├── SearchBar.tsx                 # Always-focused barcode/SKU/text search with shake feedback
    ├── CategoryChips.tsx             # Touch-friendly category filter chips
    ├── ProductGrid.tsx               # Grid & compact list view with stock badges and skeletons
    ├── CustomerSelector.tsx          # Walk-in default + searchable customer dropdown
    ├── QuickAddCustomerModal.tsx     # Fast Name + Phone customer creation with validation
    ├── Cart.tsx                      # Stepper, editable qty, item/bill discounts, totals, Pay (F9)
    ├── HeldBillsBar.tsx              # Bottom strip of held bills with recall confirmation
    ├── PaymentModal.tsx              # Cash (quick-cash + change), UPI, Card, Split & Partial payments
    ├── ReceiptPreview.tsx            # 80mm / 58mm / A4 print preview + dedicated @media print CSS
    ├── ReturnScreen.tsx              # Past bill lookup, item return validation & refund receipt
    ├── ShiftOpenModal.tsx            # Start-of-day cashier & opening cash lock screen
    ├── ShiftCloseScreen.tsx          # EOD reconciliation, expected vs counted cash, shift print
    ├── ShortcutsHelp.tsx             # Keyboard shortcuts reference overlay (?)
    └── SettingsModal.tsx             # Paper size, header/footer, sound, theme, hardware toggles
```

## Running the Project

From the workspace root (`e:\Projects\Nirvagam`):

```bash
npm run dev:frontend
```

Open `http://localhost:3000/pos` in Chrome or Edge.

## Billing and accounting persistence

`PosService` loads products and customers from the backend. Checkout posts to
`POST /sales/pos-checkout`, which uses the existing Sales transaction to persist
the POS receipt, stock movement, actual inventory COGS, customer receipt and
Double-Entry journal. Returns post `SALES_RETURN` documents against the original
POS receipt. Held bills, cashier shifts and receipt preferences remain local UI
state until durable POS shift/hold tables are added.

## Connecting Thermal Printer & Cash Drawer Hardware

Hardware hooks live in [hardware.ts](file:///e:/Projects/Nirvagam/frontend/src/services/pos/hardware.ts):

- **`sendToThermalPrinter(bill, settings)`**: Currently logs the receipt payload and falls back to `window.print()` using `.pos-receipt-printable` CSS in [globals.css](file:///e:/Projects/Nirvagam/frontend/src/app/globals.css). Replace with WebUSB / WebSerial ESC/POS byte serialization or a local print agent (`http://localhost:9100`).
- **`openCashDrawer(settings)`**: Enabled via the **Cash Drawer Integration** toggle in POS Settings. Replace the stub with an `ESC p 0 25 250` command sent to your thermal printer's RJ11 kick port.
