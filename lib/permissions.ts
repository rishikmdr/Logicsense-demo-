/** Every action in LogiSense is guarded by one of these. An administrator combines them into personas; the app has no built-in roles. */
export const PERMISSIONS = [
  { group: "Enquiries", items: [
    ["inbox.view", "See the inbox"],
    ["inbox.work", "Answer messages and turn them into enquiries"],
    ["inbox.assign", "Hand messages and enquiries to other people"],
    ["match.confirm", "Confirm clear matches"],
    ["match.settle", "Settle unsure matches, split and join loads"],
  ]},
  { group: "Loads", items: [
    ["load.view", "See loads in their own branch"],
    ["load.view_all", "See loads in every branch"],
    ["load.edit", "Edit load details, quantities and notes"],
    ["load.assign", "Change who runs a load"],
    ["load.close", "Mark loads lost, cancelled or closed"],
  ]},
  { group: "Price and booking", items: [
    ["price.quote", "Create and send quotes"],
    ["price.change", "Change a calculated price"],
    ["price.approve_low", "Approve a price below the minimum margin"],
    ["price.prefer_vendor", "Give one vendor a different price or preference"],
    ["profit.view", "See cost, margin and profit"],
    ["rates.manage", "Edit the rate card and surcharges (shows partner cost)"],
    ["booking.confirm", "Confirm bookings"],
    ["booking.override", "Override booking rules"],
    ["credit.change", "Change credit limits and approve credit overruns"],
  ]},
  { group: "Moving loads", items: [
    ["plan.edit", "Plan legs and propose shared space"],
    ["plan.approve", "Approve ships, trucks and shared space"],
    ["dispatch.release", "Release a leg to move"],
    ["track.update", "Add tracking updates"],
    ["alert.work", "Take and resolve alerts"],
    ["partner.manage", "Edit partners and their papers"],
    ["docs.add", "Add papers to a load"],
    ["docs.verify", "Verify or reject papers"],
  ]},
  { group: "Money", items: [
    ["money.view", "See invoices, partner bills and money owed"],
    ["money.invoice", "Create invoices and record money received"],
    ["money.bill", "Record partner bills and payments"],
    ["money.approve_bill", "Approve bills above the agreed cost"],
    ["claim.manage", "Open and settle claims"],
  ]},
  { group: "Company", items: [
    ["company.view", "See the company view"],
    ["target.edit", "Set revenue and margin targets"],
    ["export.data", "Download data to Excel"],
    ["import.data", "Import data from Excel"],
    ["ai.ask", "Ask the assistant questions"],
    ["handover.write", "Write shift handovers"],
    ["vendor.manage", "Edit vendors and clients"],
    ["fleet.manage", "Manage own vehicles, when that is switched on"],
  ]},
  { group: "Administration", items: [
    ["admin.people", "Manage people and personas"],
    ["admin.rules", "Change rules and limits"],
    ["admin.setup", "Change cargo types, branches, places and settings"],
    ["admin.connections", "Manage connections and access keys"],
    ["history.view", "See the full decision history"],
  ]},
] as const;

export const ALL_PERMISSIONS: string[] = PERMISSIONS.flatMap((g) => g.items.map((i) => i[0] as string));
export const PERMISSION_LABEL: Record<string, string> = Object.fromEntries(PERMISSIONS.flatMap((g) => g.items.map((i) => [i[0], i[1]])));

const executive = ["inbox.view", "inbox.work", "match.confirm", "load.view", "load.edit", "price.quote", "booking.confirm", "track.update", "docs.add", "alert.work", "ai.ask", "handover.write"];
const supervisor = [...executive, "inbox.assign", "match.settle", "load.view_all", "load.assign", "load.close", "price.change", "price.prefer_vendor", "plan.edit", "dispatch.release", "docs.verify", "partner.manage", "vendor.manage", "export.data", "import.data", "claim.manage"];
const senior = [...supervisor, "plan.approve", "price.approve_low", "booking.override", "money.view"];
const operations = [...senior, "company.view", "history.view", "profit.view", "rates.manage", "money.approve_bill", "credit.change"];

/** Starting personas. Administrators can rename, change, add to or remove any of them. */
export const STARTER_PERSONAS: { name: string; description: string; home: string; permissions: string[] }[] = [
  { name: "Executive", home: "day", description: "Answers enquiries, asks for missing details, sends quotes and keeps vendors informed.", permissions: executive },
  { name: "Supervisor", home: "loads", description: "Works load by load, settles unsure matches, changes prices and fixes trouble. Does not see profit.", permissions: supervisor },
  { name: "Senior supervisor", home: "loads", description: "Approves exceptions: low prices, booking overrides, ships and shared space.", permissions: senior },
  { name: "Operations head", home: "monitor", description: "Runs movement across all branches and sees cost and profit.", permissions: operations },
  { name: "Vice president", home: "company", description: "Watches revenue, profit, vendors and routes. Approves large exceptions.", permissions: [...operations, "fleet.manage"] },
  { name: "Chief executive", home: "company", description: "Sees everything and can drill into any load.", permissions: ALL_PERMISSIONS.filter((p) => !p.startsWith("admin.")) },
  { name: "Accounts", home: "money", description: "Invoices, partner bills, payments, credit and claims.", permissions: ["load.view", "load.view_all", "money.view", "money.invoice", "money.bill", "credit.change", "claim.manage", "docs.add", "vendor.manage", "export.data", "ai.ask"] },
  { name: "Administrator", home: "admin", description: "Sets up people, personas, rules, cargo types and connections.", permissions: ["admin.people", "admin.rules", "admin.setup", "admin.connections", "history.view", "load.view", "load.view_all", "rates.manage", "import.data", "export.data", "partner.manage", "vendor.manage"] },
];

export const HOMES = [["day", "My day"], ["loads", "Load board"], ["monitor", "Monitoring"], ["company", "Company"], ["money", "Money"], ["admin", "Administration"], ["inbox", "Inbox"]] as const;
