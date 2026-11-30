# POS Billing Interface

A touch-friendly, keyboard-first Point of Sale (POS) billing terminal built with Next.js, React, and Tailwind CSS.

## Folder Structure

```text
frontend/src/
├── app/pos/page.tsx                  # Main single-screen POS terminal & state orchestration
├── services/pos/
│   ├── types.ts                      # Domain models (Product, Customer, CartItem, Bill, Shift, Settings)
│   ├── mock-data.ts                  # 42 mock products across 6 categories, 10 customers, 3 sample bills
│   ├── calculations.ts               # Line/bill discount, GST tax, and nearest-rupee round-off math
│   ├── hardware.ts                   # Web Audio beep + thermal printer & cash drawer integration stubs
│   └── pos.service.ts                # Data/service layer (localStorage-backed mock, ready for API swap)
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

## Connecting the Real Billing API

All data operations go through `PosService` in [pos.service.ts](file:///e:/Projects/Nirvagam/frontend/src/services/pos/pos.service.ts). To switch from mock data to your backend:

1. Replace `PosService.getProducts()`, `getCustomers()`, `createCustomer()`, `findBills()`, `completeBill()`, `processReturn()`, `openShift()`, and `closeShift()` with `apiFetch('/pos/...')` calls.
2. Keep the same return types from [types.ts](file:///e:/Projects/Nirvagam/frontend/src/services/pos/types.ts) so zero UI components need to change.

## Connecting Thermal Printer & Cash Drawer Hardware

Hardware hooks live in [hardware.ts](file:///e:/Projects/Nirvagam/frontend/src/services/pos/hardware.ts):

- **`sendToThermalPrinter(bill, settings)`**: Currently logs the receipt payload and falls back to `window.print()` using `.pos-receipt-printable` CSS in [globals.css](file:///e:/Projects/Nirvagam/frontend/src/app/globals.css). Replace with WebUSB / WebSerial ESC/POS byte serialization or a local print agent (`http://localhost:9100`).
- **`openCashDrawer(settings)`**: Enabled via the **Cash Drawer Integration** toggle in POS Settings. Replace the stub with an `ESC p 0 25 250` command sent to your thermal printer's RJ11 kick port.
