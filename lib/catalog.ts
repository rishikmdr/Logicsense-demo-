/** Starting set-up: rules, cargo types and places. All of it can be edited in the app afterwards. */
export type Mode = "off" | "warn" | "approval" | "stop";
export const RULES: { key: string; area: string; name: string; description: string; mode: Mode; params?: Record<string, number>; override: string; fixed?: boolean }[] = [
  { key: "reply_time", area: "Enquiries", name: "Answer every message in time", description: "Raise an alert when a message has no answer after this many hours.", mode: "warn", params: { hours: 4 }, override: "inbox.assign" },
  { key: "missing_details", area: "Enquiries", name: "Quote with details missing", description: "Check that cargo, quantity, route and date are known before a quote is made.", mode: "approval", override: "price.change" },
  { key: "min_margin", area: "Price", name: "Minimum margin", description: "A quote below this margin needs a second person.", mode: "approval", params: { percent: 8 }, override: "price.approve_low" },
  { key: "vendor_price", area: "Price", name: "One price for every vendor", description: "Giving one vendor a different price needs permission and a reason.", mode: "approval", override: "price.prefer_vendor" },
  { key: "quote_expired", area: "Price", name: "Use an expired quote", description: "Booking against a quote that has passed its date.", mode: "approval", override: "price.change" },
  { key: "open_match", area: "Booking", name: "Book while a match is unsettled", description: "An unsure duplicate is still waiting for a decision on this load.", mode: "approval", override: "match.settle" },
  { key: "quantity_unconfirmed", area: "Booking", name: "Book with the quantity unconfirmed", description: "Vendors gave different quantities and nobody has confirmed the real one.", mode: "approval", override: "booking.override" },
  { key: "written_acceptance", area: "Booking", name: "Written acceptance", description: "A booking needs the vendor's acceptance in writing.", mode: "approval", override: "booking.override" },
  { key: "shipper_details", area: "Booking", name: "Shipper and cargo details", description: "A booking needs the shipper's name.", mode: "approval", override: "booking.override" },
  { key: "advance_paid", area: "Booking", name: "Advance payment or credit", description: "Without agreed credit, an advance must be received before the load moves.", mode: "approval", params: { percent: 30 }, override: "booking.override" },
  { key: "first_firm", area: "Booking", name: "First firm booking wins", description: "Choosing a different vendor once a load is booked.", mode: "approval", override: "booking.override" },
  { key: "same_identifiers", area: "Booking", name: "Second duplicate check", description: "The same shipper, container or chassis number is already on another live load.", mode: "approval", override: "match.settle" },
  { key: "credit_limit", area: "Booking", name: "Vendor credit limit", description: "The booking would take the vendor over the agreed credit.", mode: "approval", override: "credit.change" },
  { key: "legal_papers", area: "Moving", name: "No papers, no dispatch", description: "Legally required papers must be verified before cargo moves. This one cannot be switched off.", mode: "stop", override: "", fixed: true },
  { key: "second_check", area: "Moving", name: "Second person checks legal papers", description: "The person who added a legal paper should not be the one who verifies it.", mode: "warn", override: "plan.approve" },
  { key: "partner_papers", area: "Moving", name: "Partner licence and insurance", description: "A partner with a missing or expired licence or insurance cannot move cargo.", mode: "stop", override: "" },
  { key: "partner_checks", area: "Moving", name: "Partner background checks", description: "Contact and history checks are done before a partner's first load.", mode: "approval", override: "plan.approve" },
  { key: "company_papers", area: "Moving", name: "Company papers", description: "Papers your company asks for, beyond the legal ones.", mode: "approval", override: "plan.approve" },
  { key: "cargo_checks", area: "Moving", name: "Cargo checks done", description: "Checks set for the cargo type, such as pre-cooling or lashing photos.", mode: "approval", override: "plan.approve" },
  { key: "cargo_fit", area: "Moving", name: "Cargo fit when sharing", description: "The ship, train or truck refuses this cargo, or it cannot travel with what is on board.", mode: "stop", override: "" },
  { key: "space_left", area: "Moving", name: "Enough space", description: "More weight or volume than the ship, train or truck has free.", mode: "stop", override: "" },
  { key: "port_cutoff", area: "Moving", name: "Port cut-off", description: "The cargo reaches the port after its cut-off time.", mode: "approval", override: "plan.approve" },
  { key: "space_approval", area: "Moving", name: "Second look at shared space", description: "A person approves each shared ship, train or truck.", mode: "approval", override: "plan.approve" },
  { key: "silent_partner", area: "Moving", name: "Silent partner", description: "Ask the partner, then alert a person, when no update arrives within the agreed time plus this many hours.", mode: "warn", params: { hours: 6 }, override: "alert.work" },
  { key: "late_leg", area: "Moving", name: "Late arrival", description: "Raise an alert when a leg is expected later than planned by this many hours.", mode: "warn", params: { hours: 12 }, override: "alert.work" },
  { key: "expiring_papers", area: "Moving", name: "Expiring partner papers", description: "Warn this many days before a licence or insurance ends.", mode: "warn", params: { days: 30 }, override: "partner.manage" },
  { key: "bill_over", area: "Money", name: "Bill above agreed cost", description: "A partner bill is more than the agreed cost by over this percentage.", mode: "approval", params: { percent: 2 }, override: "money.approve_bill" },
  { key: "delivery_proof", area: "Money", name: "Invoice before proof of delivery", description: "Invoicing a delivered load without a signed proof of delivery.", mode: "warn", override: "money.approve_bill" },
  { key: "close_unpaid", area: "Money", name: "Close with money outstanding", description: "Closing a load with unpaid invoices, unpaid bills or open claims.", mode: "approval", override: "money.approve_bill" },
];

type Doc = { kind: string; legal: boolean; phase: "dispatch" | "delivery" };
const d = (kind: string, legal = true, phase: Doc["phase"] = "dispatch"): Doc => ({ kind, legal, phase });
const POD = d("Proof of delivery", false, "delivery");
const base = [d("Commercial invoice"), d("Packing list")];
type Question = { key: string; label: string; kind: "text" | "number" | "yesno"; required?: boolean };
const qn = (key: string, label: string, kind: Question["kind"] = "text", required = false): Question => ({ key, label, kind, required });
type Check = { name: string; phase: "dispatch" | "delivery" };
const ck = (name: string, phase: Check["phase"] = "dispatch"): Check => ({ name, phase });

export const CARGO_TYPES: { name: string; category: string; unit: string; modes: string[]; tags: string[]; temp?: [number, number]; questions: Question[]; documents: Doc[]; checks: Check[]; notes?: string }[] = [
  { name: "General packed cargo", category: "General", unit: "tonne", modes: ["road", "rail", "sea", "air"], tags: [], questions: [qn("packing", "How is it packed?")], documents: [...base, POD], checks: [] },
  { name: "Full containers", category: "Container", unit: "container", modes: ["road", "rail", "sea"], tags: [], questions: [qn("size", "Container size (20, 40, 40HC)", "text", true), qn("seal", "Seal number")], documents: [...base, d("Verified gross mass"), d("Shipping bill"), POD], checks: [ck("Seal number recorded")] },
  { name: "Trucks and vehicles", category: "Vehicles", unit: "unit", modes: ["sea", "road", "rail"], tags: ["wheeled"], questions: [qn("model", "Make and model", "text", true), qn("running", "Can they drive on board?", "yesno", true), qn("dims", "Length x width x height"), qn("fuel", "Fuel or battery in the vehicle")], documents: [...base, d("Vehicle invoice or registration"), d("Shipping bill"), POD], checks: [ck("Chassis numbers recorded"), ck("Condition photos taken"), ck("Condition photos at delivery", "delivery")] },
  { name: "Steel and metals", category: "Metal", unit: "tonne", modes: ["road", "rail", "sea"], tags: ["heavy", "dense"], questions: [qn("form", "Coils, sheets, bars or pipes?", "text", true), qn("piece", "Heaviest piece in tonnes", "number")], documents: [...base, d("Mill test certificate", false), d("Shipping bill"), POD], checks: [ck("Lashing photos taken")] },
  { name: "Machinery and project cargo", category: "Project", unit: "FRT", modes: ["road", "sea", "rail", "air"], tags: ["heavy", "oversize"], questions: [qn("dims", "Largest piece: length x width x height", "text", true), qn("piece", "Heaviest piece in tonnes", "number", true), qn("lifting", "Lifting points and drawing available?", "yesno")], documents: [...base, d("Dimension drawing", false), d("Over-size movement permit"), d("Shipping bill"), POD], checks: [ck("Route survey done"), ck("Lift plan approved"), ck("Lashing plan approved")], notes: "Priced per freight tonne: the larger of weight and volume." },
  { name: "Food grains and sugar", category: "Food", unit: "tonne", modes: ["road", "rail", "sea"], tags: ["food", "dry"], questions: [qn("packing", "Bags or loose?", "text", true), qn("moisture", "Moisture percentage", "number")], documents: [...base, d("Plant health certificate"), d("Fumigation certificate"), d("Food safety certificate"), POD], checks: [ck("Hold or container clean and dry")] },
  { name: "Chilled and frozen food", category: "Cold", unit: "tonne", modes: ["road", "sea", "air"], tags: ["food", "cold"], temp: [-20, 5], questions: [qn("temperature", "Temperature to hold, in Celsius", "number", true), qn("life", "Days before it spoils", "number")], documents: [...base, d("Health certificate"), d("Food safety certificate"), POD], checks: [ck("Pre-cooled before loading"), ck("Temperature recorder fitted"), ck("Temperature record checked", "delivery")] },
  { name: "Medicines", category: "Pharma", unit: "kg", modes: ["air", "road", "sea"], tags: ["cold", "valuable"], temp: [2, 25], questions: [qn("temperature", "Temperature range", "text", true), qn("licence", "Drug licence number")], documents: [...base, d("Drug export licence"), d("Batch certificate"), POD], checks: [ck("Temperature recorder fitted"), ck("Temperature record checked", "delivery")] },
  { name: "Petrol, diesel and fuel", category: "Fuel", unit: "kilolitre", modes: ["road", "rail", "sea", "pipeline"], tags: ["hazardous", "liquid", "odour"], questions: [qn("un", "UN number", "text", true), qn("flash", "Flash point"), qn("tank", "Tanker or tank container?")], documents: [d("Commercial invoice"), d("Safety data sheet"), d("Dangerous goods declaration"), d("Petroleum transport licence"), POD], checks: [ck("Tank clean and tested"), ck("Driver holds dangerous goods training"), ck("Quantity dipped at delivery", "delivery")] },
  { name: "Chemicals and hazardous goods", category: "Hazardous", unit: "tonne", modes: ["road", "sea", "rail"], tags: ["hazardous", "odour"], questions: [qn("un", "UN number", "text", true), qn("class", "Hazard class", "text", true), qn("group", "Packing group")], documents: [...base, d("Safety data sheet"), d("Dangerous goods declaration"), d("Shipping bill"), POD], checks: [ck("Labels and placards fitted"), ck("Emergency contact shared")] },
  { name: "Coal, ore and minerals", category: "Bulk", unit: "tonne", modes: ["rail", "road", "sea"], tags: ["dusty", "dense", "bulk"], questions: [qn("grade", "Grade"), qn("moisture", "Moisture percentage", "number")], documents: [d("Commercial invoice"), d("Mining or transport permit"), d("Quality certificate", false), POD], checks: [ck("Draft or weighbridge reading taken")] },
  { name: "Cement and building material", category: "Bulk", unit: "tonne", modes: ["road", "rail", "sea"], tags: ["dusty", "dry"], questions: [qn("packing", "Bags or loose?", "text", true)], documents: [...base, POD], checks: [ck("Rain cover ready")] },
  { name: "Edible oil and liquids", category: "Liquid", unit: "kilolitre", modes: ["road", "sea", "rail"], tags: ["food", "liquid"], questions: [qn("tank", "Flexitank, tanker or drums?", "text", true)], documents: [...base, d("Food safety certificate"), d("Tank cleaning certificate"), POD], checks: [ck("Last three cargoes checked"), ck("Quantity measured at delivery", "delivery")] },
  { name: "Garments and textiles", category: "Textile", unit: "carton", modes: ["sea", "air", "road"], tags: ["dry"], questions: [qn("cartons", "Carton size")], documents: [...base, d("Certificate of origin", false), d("Shipping bill"), POD], checks: [] },
  { name: "Electronics and valuables", category: "Valuable", unit: "carton", modes: ["air", "road"], tags: ["valuable", "dry"], questions: [qn("battery", "Contains lithium batteries?", "yesno", true), qn("value", "Declared value")], documents: [...base, d("Insurance certificate"), POD], checks: [ck("Escort or sealed vehicle arranged")] },
  { name: "Livestock", category: "Live", unit: "head", modes: ["road", "sea", "air"], tags: ["live", "odour"], questions: [qn("species", "Animal", "text", true)], documents: [d("Commercial invoice"), d("Veterinary certificate"), d("Import permit"), POD], checks: [ck("Rest, feed and water plan")] },
  { name: "Household and relocation goods", category: "General", unit: "cubic metre", modes: ["road", "sea", "air"], tags: [], questions: [qn("list", "Item list ready?", "yesno")], documents: [d("Packing list"), d("Identity and address proof"), POD], checks: [ck("Packing photos taken")] },
  { name: "Parcels and small shipments", category: "Parcel", unit: "kg", modes: ["road", "air"], tags: [], questions: [], documents: [d("Commercial invoice"), POD], checks: [] },
  { name: "Waste and scrap", category: "Waste", unit: "tonne", modes: ["road", "sea", "rail"], tags: ["odour", "dusty"], questions: [qn("kind", "What kind of scrap?", "text", true)], documents: [...base, d("Pre-shipment inspection certificate"), d("Environmental consent"), POD], checks: [ck("Radiation check done")] },
  { name: "Anything else", category: "General", unit: "tonne", modes: ["road", "rail", "sea", "air", "pipeline"], tags: [], questions: [qn("what", "Describe the cargo", "text", true)], documents: [...base, POD], checks: [] },
];

/** Cargo that must not share a hold, wagon or vehicle. */
export const CANNOT_MIX: [string, string, string][] = [
  ["food", "hazardous", "Food cannot travel with hazardous goods"],
  ["food", "odour", "Food picks up smells from this cargo"],
  ["food", "dusty", "Dust from this cargo would spoil food"],
  ["food", "live", "Food cannot travel with animals"],
  ["live", "hazardous", "Animals cannot travel with hazardous goods"],
  ["dry", "liquid", "A leak would damage dry cargo"],
];

/** Units people use, and what they measure. Factor converts to the first unit in each family. */
export const UNITS: Record<string, { family: "weight" | "volume" | "count" | "freight" | "distance"; factor: number; plural: string; words: string[] }> = {
  tonne: { family: "weight", factor: 1, plural: "tonnes", words: ["t", "mt", "ton", "tons", "tonne", "tonnes", "mts", "tn", "metric"] },
  kg: { family: "weight", factor: 0.001, plural: "kg", words: ["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms"] },
  quintal: { family: "weight", factor: 0.1, plural: "quintals", words: ["quintal", "quintals", "qtl"] },
  "cubic metre": { family: "volume", factor: 1, plural: "cubic metres", words: ["cbm", "m3", "cubic"] },
  kilolitre: { family: "volume", factor: 1, plural: "kilolitres", words: ["kl", "kilolitre", "kilolitres", "kiloliter", "kiloliters"] },
  litre: { family: "volume", factor: 0.001, plural: "litres", words: ["l", "ltr", "litre", "litres", "liters", "liter"] },
  unit: { family: "count", factor: 1, plural: "units", words: ["unit", "units", "truck", "trucks", "vehicle", "vehicles", "nos", "no", "pcs", "pieces", "machines", "tractors", "cars", "buses", "tippers", "excavators", "transformers"] },
  container: { family: "count", factor: 1, plural: "containers", words: ["container", "containers", "fcl", "feu", "teu", "boxes", "x20", "x40"] },
  carton: { family: "count", factor: 1, plural: "cartons", words: ["carton", "cartons", "ctn", "ctns", "box"] },
  pallet: { family: "count", factor: 1, plural: "pallets", words: ["pallet", "pallets", "plt"] },
  head: { family: "count", factor: 1, plural: "head", words: ["head", "goats", "sheep", "cattle"] },
  FRT: { family: "freight", factor: 1, plural: "FRT", words: ["frt"] },
  trip: { family: "count", factor: 1, plural: "trips", words: ["trip", "trips"] },
  km: { family: "distance", factor: 1, plural: "km", words: ["km", "kms"] },
};

export const LOCATIONS: [string, string, "port" | "city" | "airport" | "rail" | "border", number, number, string, string[]][] = [
  ["Mumbai (Nhava Sheva)", "India", "port", 18.95, 72.95, "INNSA", ["mumbai", "bombay", "nhava sheva", "jnpt", "jnpa", "nsa"]],
  ["Mundra", "India", "port", 22.74, 69.71, "INMUN", ["mundra"]],
  ["Kandla", "India", "port", 23.03, 70.22, "INIXY", ["kandla", "deendayal", "gandhidham"]],
  ["Chennai", "India", "port", 13.1, 80.3, "INMAA", ["chennai", "madras", "ennore"]],
  ["Visakhapatnam", "India", "port", 17.69, 83.28, "INVTZ", ["visakhapatnam", "vizag"]],
  ["Kolkata (Haldia)", "India", "port", 22.03, 88.06, "INHAL", ["kolkata", "calcutta", "haldia"]],
  ["Kochi", "India", "port", 9.97, 76.26, "INCOK", ["kochi", "cochin"]],
  ["Paradip", "India", "port", 20.26, 86.67, "INPRT", ["paradip", "paradeep"]],
  ["Delhi", "India", "city", 28.61, 77.21, "INDEL", ["delhi", "new delhi", "ncr", "gurgaon", "noida", "faridabad"]],
  ["Pune", "India", "city", 18.52, 73.86, "", ["pune", "chakan"]],
  ["Ahmedabad", "India", "city", 23.02, 72.57, "", ["ahmedabad", "sanand"]],
  ["Bengaluru", "India", "city", 12.97, 77.59, "", ["bengaluru", "bangalore", "hosur"]],
  ["Hyderabad", "India", "city", 17.39, 78.49, "", ["hyderabad"]],
  ["Jamshedpur", "India", "city", 22.8, 86.2, "", ["jamshedpur", "tatanagar"]],
  ["Nagpur", "India", "city", 21.15, 79.09, "", ["nagpur"]],
  ["Ludhiana", "India", "city", 30.9, 75.86, "", ["ludhiana"]],
  ["Indore", "India", "city", 22.72, 75.86, "", ["indore", "pithampur"]],
  ["Jaipur", "India", "city", 26.91, 75.79, "", ["jaipur"]],
  ["Raipur", "India", "city", 21.25, 81.63, "", ["raipur", "bhilai"]],
  ["Coimbatore", "India", "city", 11.02, 76.96, "", ["coimbatore", "tiruppur"]],
  ["Guwahati", "India", "city", 26.14, 91.74, "", ["guwahati"]],
  ["Dadri rail terminal", "India", "rail", 28.55, 77.55, "", ["dadri", "tughlakabad", "icd delhi"]],
  ["Delhi Airport", "India", "airport", 28.56, 77.1, "DEL", ["delhi airport", "igi"]],
  ["Mumbai Airport", "India", "airport", 19.09, 72.87, "BOM", ["mumbai airport"]],
  ["Attari border", "India", "border", 31.6, 74.57, "", ["attari", "wagah"]],
  ["Petrapole border", "India", "border", 23.04, 88.88, "", ["petrapole", "benapole"]],
  ["Raxaul border", "India", "border", 26.98, 84.85, "", ["raxaul", "birgunj"]],
  ["Dhaka", "Bangladesh", "city", 23.81, 90.41, "", ["dhaka"]],
  ["Chattogram", "Bangladesh", "port", 22.31, 91.8, "BDCGP", ["chattogram", "chittagong"]],
  ["Kathmandu", "Nepal", "city", 27.72, 85.32, "", ["kathmandu", "nepal"]],
  ["Colombo", "Sri Lanka", "port", 6.95, 79.84, "LKCMB", ["colombo", "sri lanka"]],
  ["Singapore", "Singapore", "port", 1.26, 103.8, "SGSIN", ["singapore"]],
  ["Port Klang", "Malaysia", "port", 3.0, 101.35, "MYPKG", ["port klang", "klang", "malaysia"]],
  ["Shanghai", "China", "port", 31.0, 122.0, "CNSHA", ["shanghai"]],
  ["Ho Chi Minh City", "Vietnam", "port", 10.5, 107.0, "VNSGN", ["ho chi minh", "saigon", "vietnam"]],
  ["Jebel Ali (Dubai)", "United Arab Emirates", "port", 25.01, 55.06, "AEJEA", ["jebel ali", "dubai", "uae"]],
  ["Dubai Airport", "United Arab Emirates", "airport", 25.25, 55.36, "DXB", ["dubai airport", "dxb"]],
  ["Dammam", "Saudi Arabia", "port", 26.5, 50.2, "SADMM", ["dammam"]],
  ["Jeddah", "Saudi Arabia", "port", 21.48, 39.17, "SAJED", ["jeddah"]],
  ["Salalah", "Oman", "port", 16.95, 54.0, "OMSLL", ["salalah", "oman"]],
  ["Mombasa", "Kenya", "port", -4.06, 39.67, "KEMBA", ["mombasa", "kenya"]],
  ["Nairobi", "Kenya", "city", -1.29, 36.82, "", ["nairobi"]],
  ["Kampala", "Uganda", "city", 0.35, 32.58, "", ["kampala", "uganda"]],
  ["Dar es Salaam", "Tanzania", "port", -6.83, 39.3, "TZDAR", ["dar es salaam", "dar", "tanzania"]],
  ["Lusaka", "Zambia", "city", -15.39, 28.32, "", ["lusaka", "zambia"]],
  ["Djibouti", "Djibouti", "port", 11.6, 43.15, "DJJIB", ["djibouti"]],
  ["Addis Ababa", "Ethiopia", "city", 9.03, 38.74, "", ["addis ababa", "addis", "ethiopia"]],
  ["Durban", "South Africa", "port", -29.87, 31.03, "ZADUR", ["durban", "south africa"]],
  ["Maputo", "Mozambique", "port", -25.97, 32.6, "MZMPM", ["maputo", "mozambique"]],
  ["Lagos", "Nigeria", "port", 6.43, 3.38, "NGAPP", ["lagos", "apapa", "nigeria"]],
  ["Tema", "Ghana", "port", 5.63, 0.01, "GHTEM", ["tema", "ghana", "accra"]],
  ["Port Said", "Egypt", "port", 31.26, 32.31, "EGPSD", ["port said", "egypt"]],
  ["Hamburg", "Germany", "port", 53.54, 9.98, "DEHAM", ["hamburg", "germany"]],
  ["Rotterdam", "Netherlands", "port", 51.95, 4.1, "NLRTM", ["rotterdam", "netherlands"]],
  ["Antwerp", "Belgium", "port", 51.3, 4.3, "BEANR", ["antwerp", "belgium"]],
  ["Felixstowe", "United Kingdom", "port", 51.95, 1.32, "GBFXT", ["felixstowe", "london", "uk"]],
  ["Frankfurt Airport", "Germany", "airport", 50.04, 8.56, "FRA", ["frankfurt"]],
  ["New York", "United States", "port", 40.55, -74.0, "USNYC", ["new york", "newark"]],
  ["Houston", "United States", "port", 29.4, -94.7, "USHOU", ["houston", "texas"]],
  ["Los Angeles", "United States", "port", 33.73, -118.25, "USLAX", ["los angeles", "long beach"]],
  ["Santos", "Brazil", "port", -24.0, -46.3, "BRSSZ", ["santos", "brazil"]],
  ["Sydney", "Australia", "port", -33.97, 151.23, "AUSYD", ["sydney", "australia"]],
];

export const SURCHARGES: { name: string; kind: "percent" | "per_unit" | "fixed"; value: number; applies: string[]; mode?: string }[] = [
  { name: "Fuel adjustment", kind: "percent", value: 6, applies: [] },
  { name: "Port and terminal handling", kind: "percent", value: 4, applies: [], mode: "sea" },
  { name: "Hazardous handling", kind: "percent", value: 12, applies: ["hazardous"] },
  { name: "Temperature control", kind: "percent", value: 15, applies: ["cold"] },
  { name: "Heavy or over-size handling", kind: "percent", value: 10, applies: ["oversize"] },
  { name: "Papers and filing", kind: "fixed", value: 6500, applies: [] },
];

export const FX: Record<string, number> = { INR: 1, USD: 88, EUR: 101, GBP: 117, AED: 24, SGD: 68 };
export const STAGES = ["enquiry", "quoted", "booked", "planned", "moving", "delivered", "invoiced", "closed"] as const;
export const STAGE_LABEL: Record<string, string> = { enquiry: "Enquiry", quoted: "Quoted", booked: "Booked", planned: "Planned", moving: "Moving", delivered: "Delivered", invoiced: "Invoiced", closed: "Closed", lost: "Lost", cancelled: "Cancelled" };
export const EVENT_TYPES: [string, string][] = [["picked_up", "Picked up"], ["departed", "Departed"], ["position", "On the way"], ["arrived", "Arrived"], ["customs_hold", "Held at customs"], ["customs_cleared", "Cleared customs"], ["port_wait", "Waiting at port"], ["border_wait", "Waiting at border"], ["breakdown", "Breakdown"], ["condition", "Cargo condition"], ["damage", "Damage reported"], ["delay", "Delay reported"], ["delivered", "Delivered"], ["note", "Note"]];
