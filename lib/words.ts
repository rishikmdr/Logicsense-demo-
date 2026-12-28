import { CARGO_TYPES, LOCATIONS, UNITS, STAGE_LABEL } from "./catalog";

/** Everyday words for each cargo type, used by the built-in reader when Claude is not connected. Romanised Hindi is included. */
const CARGO_WORDS: Record<string, string[]> = {
  "Trucks and vehicles": ["truck", "jcb", "tipper", "dumper", "tractor", "tractor head", "bus", "buses", "minibus", "mini bus", "car", "van", "pickup van", "suv", "trailer", "vehicle", "excavator", "backhoe", "bulldozer", "road roller", "forklift", "motorcycle", "motorbike", "scooter", "two wheeler", "three wheeler", "auto rickshaw", "ambulance"],
  "Steel and metals": ["angle", "channel", "girder", "beam", "forging", "casting", "wire", "copper wire", "fastener", "nut and bolt", "sponge iron", "ferro alloy", "tin plate", "lead ingot", "nickel", "brass", "stainless steel", "iron rod", "hr sheet", "cr sheet", "steel", "stell", "coil", "rebar", "tmt", "sariya", "saria", "loha", "billet", "pipe", "wire rod", "hr coil", "cr coil", "hot rolled", "cold rolled", "galvanised", "galvanized", "aluminium", "aluminum", "copper", "zinc", "ingot", "metal", "cathode", "pig iron", "steel plate", "steel sheet"],
  "Machinery and project cargo": ["reach stacker", "cnc", "lathe", "motor", "pump", "chiller", "wind blade", "turbine blade", "plant and machinery", "switchgear", "conveyor", "crusher", "furnace", "rig", "electric motor", "printing press", "machinery", "machine", "transformer", "turbine", "boiler", "generator", "generator set", "diesel generator", "dg set", "genset", "compressor", "project cargo", "odc", "crane", "press machine", "hydraulic press", "textile machinery", "equipment", "reactor", "windmill", "heat exchanger", "pressure vessel"],
  "Food grains and sugar": ["orange", "santra", "fruit", "vegetable", "sabzi", "tomato", "garlic", "ginger", "turmeric", "haldi", "chilli", "mirch", "cardamom", "pepper", "jeera", "cumin", "cashew", "almond", "dry fruit", "makhana", "jaggery", "gud", "oilseed", "mustard seed", "barley", "oat", "bajra", "jowar", "ragi", "biscuit", "noodle", "animal feed", "cattle feed", "oil cake", "food item", "snack", "namkeen", "pickle", "salt", "starch", "coconut", "guar gum", "soya meal", "rice", "chawal", "basmati", "wheat", "wheet", "gehu", "gehun", "sugar", "cheeni", "chini", "maize", "corn", "pulses", "dal", "lentil", "grain", "flour", "atta", "aata", "maida", "soybean", "soybean meal", "onion", "pyaz", "pyaaz", "potato", "aloo", "spice", "masala", "tea", "coffee", "sesame", "groundnut", "millet"],
  "Chilled and frozen food": ["banana", "kela", "apple", "pomegranate", "milk", "yogurt", "paneer", "chicken", "mutton", "buffalo meat", "frozen vegetable", "strawberry", "flowers", "frozen", "chilled", "shrimp", "prawn", "jhinga", "fish", "machli", "meat", "seafood", "ice cream", "dairy", "butter", "cheese", "mango", "mangoes", "aam", "grape", "fresh fruit", "fresh vegetable"],
  "Medicines": ["capsule", "vitamin", "api", "bulk drug", "surgical", "medical supplies", "saline", "iv fluid", "diagnostic kit", "medicine", "dawai", "pharma", "pharmaceutical", "vaccine", "tablet", "insulin", "drug", "injection", "syrup", "antibiotic"],
  "Petrol, diesel and fuel": ["crude oil", "fuel oil", "light diesel oil", "ldo", "bio diesel", "biodiesel", "tar", "petrol", "diesel", "fuel", "gasoline", "kerosene", "bitumen", "furnace oil", "jet fuel", "atf", "lpg", "lng", "hsd", "motor spirit", "naphtha"],
  "Chemicals and hazardous goods": ["nitrate", "potash", "sulphur", "sulphuric acid", "peroxide", "chlorine", "dye", "pigment", "adhesive", "ink", "polymer resin", "titanium dioxide", "zinc oxide", "soda", "phosphate", "insecticide", "herbicide", "fireworks", "explosive", "acetone", "toner", "chemical", "acid", "solvent", "caustic", "caustic soda", "hazardous", "pesticide", "resin", "methanol", "ethanol", "fertiliser", "fertilizer", "urea", "paint", "soda ash", "bleach", "toluene", "ammonia"],
  "Coal, ore and minerals": ["copper concentrate", "concentrate", "dolomite", "quartz", "silica", "mica", "kaolin", "china clay", "chrome ore", "pet coke", "petcoke", "rock phosphate", "rock salt", "stone slab", "talc", "coal", "koyla", "iron ore", "ore", "bauxite", "limestone", "mineral", "manganese", "gypsum", "coke", "granite", "marble", "barite", "bentonite", "feldspar"],
  "Cement and building material": ["gypsum board", "plaster", "putty", "rmc", "ac sheet", "roofing sheet", "glass", "timber door", "paver", "bathroom fitting", "cement", "clinker", "tile", "brick", "sand", "aggregate", "plywood", "glass sheet", "sanitary ware", "fly ash"],
  "Edible oil and liquids": ["olive oil", "rice bran oil", "ghee", "vanaspati", "glucose", "soft drink", "beverage", "mineral water", "beer", "milk powder liquid", "castor oil", "edible oil", "palm oil", "sunflower oil", "soya oil", "soyabean oil", "soybean oil", "mustard oil", "cooking oil", "coconut oil", "vegetable oil", "molasses", "juice", "wine"],
  "Garments and textiles": ["kapas", "sock", "jeans", "trouser", "uniform", "blanket", "jute", "silk", "wool", "polyester", "leather garment", "hosiery", "t shirt", "kurti", "home furnishing", "garment", "textile", "yarn", "cotton", "fabric", "kapda", "kapde", "apparel", "shirt", "clothing", "clothes", "towel", "bed linen", "bed sheet", "linen", "denim", "saree", "curtain", "carpet"],
  "Electronics and valuables": ["computer", "tablet pc", "printer", "refrigerator", "fridge", "washing machine", "air conditioner", "ac unit", "led light", "led bulb", "router", "inverter", "solar inverter", "silver", "diamond", "camera", "ups system", "electronics", "electronic", "mobile phone", "mobiles", "smartphone", "laptop", "chips", "server", "battery", "batteries", "led tv", "television", "solar panel", "network equipment", "jewellery", "gold"],
  "Livestock": ["camel", "pig", "hatching egg", "day old chick", "donkey", "pony", "goat", "bakri", "bakre", "sheep", "cattle", "cow", "buffalo", "buffaloes", "livestock", "horse", "poultry", "chicks"],
  "Household and relocation goods": ["used household", "sofa set", "home shifting", "ghar shift", "household", "household goods", "relocation", "relocate", "furniture", "personal effects", "bhk", "moving house", "house move", "ghar ka saman", "ghar ka samaan", "house shifting", "packers and movers"],
  "Parcels and small shipments": ["parcel", "courier", "sample", "document packet"],
  "Waste and scrap": ["old newspaper", "used battery", "used oil", "plastic waste", "cullet", "scrap", "kabad", "waste", "waste paper", "recycling", "e waste"],
  "Full containers": ["fcl", "full container", "container", "teu", "feu"],
  "General packed cargo": ["bicycle", "cycle", "shoe", "footwear", "leather", "utensil", "kitchenware", "homeware", "crockery", "cosmetics", "soap", "detergent", "stationary", "book", "umbrella", "luggage", "sports goods", "packaging material", "bearing", "cable", "fan", "ceiling fan", "automobile part", "automobile spare", "auto spare", "spares", "consumer goods", "packing material", "rubber", "crockery", "gift item", "general cargo", "general goods", "mixed goods", "auto part", "spare part", "machine part", "machinery part", "machine spare part", "engineering goods", "hand tool", "tyre", "tire", "toy", "handicraft", "paper", "stationery", "plastic", "plastic goods", "packaged goods", "fmcg"],
  "Anything else": ["expo", "booth", "log", "wood", "art work", "event material", "stage equipment", "timber", "wooden log", "exhibition", "stall material", "aircraft part", "yacht", "boat", "museum", "theatre set"],
};
/** More everyday words for the same types: trade names, Hindi and Gujarati words, and goods people name by product. They only find a type. They are never used to "correct" spelling, because so many short words would turn right words into wrong ones. */
const MORE_WORDS: Record<string, string[]> = {
  "Trucks and vehicles": "earthmover|paver machine|concrete mixer truck|transit mixer|golf cart|e rickshaw|electric scooter|electric car|motor bike|moped|sedan|hatchback|lorry chassis|truck chassis|bus chassis|tata ace|pickup truck|harvester|combine harvester|tiller|power tiller|wheel loader|skid steer|bobcat|fire engine|fire tender|caravan|tempo traveller|bike".split("|"),
  "Steel and metals": "forged part|structural steel|steel structure|steel beam|ms plate|ms pipe|ms angle|ms rod|gi pipe|gi sheet|gi wire|ss pipe|ss sheet|ss coil|ductile iron|di pipe|tor steel|sariya bundle|chadar|tamba|taamba|pital|peetal|steel bar|steel rod|flat bar|round bar|bright bar|steel wire|wire rope|wire mesh|steel tube|casing pipe|line pipe|extrusion|aluminium profile|aluminium foil|aluminium coil|bronze|tin ingot|slab steel|steel slab|ferro silicon|ferro manganese|ferro chrome|silico manganese|scaffolding|steel rail|flange|nut bolt|manhole cover|gas cylinder|steel drum empty|valve body".split("|"),
  "Machinery and project cargo": "plc panel|control panel|injection moulding machine|moulding machine|moulding press|mould|die set|tower crane|mobile crane|gantry crane|eot crane|overhead crane|escalator|elevator|storage tank|steel tank|distillation column|heat recovery|air compressor|gearbox|gear box|rolling mill|sugar mill|cement plant|plant machinery|packing machine|packaging machine|filling machine|bottling line|knitting machine|sewing machine|loom|embroidery machine|sawmill|rice mill|dredger|drilling rig|oil rig|welding machine|laser machine|milling machine|vmc|hmc|x ray machine|mri machine|wind turbine|nacelle|alternator|borewell|oversize cargo|over dimensional|solar tracker|substation|batching plant|hot mix plant|stone crusher|tractor implement|rotavator|bhatti|tunnel boring".split("|"),
  "Food grains and sugar": "anaaj|anaj|makka|makki|rajma|chickpea|chick pea|moong|masoor|matar|green pea|dry pea|kidney bean|sooji|besan|semolina|broken rice|paddy|quinoa|muesli|cereal|corn flake|popcorn|honey|shahad|papad|sauce|ketchup|pasta|noodles|vermicelli|bread|confectionery|candy|toffee|chocolate powder|cocoa|milk powder|baby food|infant formula|protein powder|tamarind|imli|red chilli|dried chilli|lal mirch|dhaniya|coriander|saunf|fennel|methi|fenugreek|ajwain|laung|cinnamon|nutmeg|saffron|asafoetida|hing|black pepper|kali mirch|lahsun|lehsun|adrak|kishmish|raisin|kaju|badam|khajur|walnut|pistachio|betel nut|supari|areca|tapioca|sabudana|cassava|sweet potato|cabbage|cauliflower|carrot|cucumber|lemon|nimbu|watermelon|tarbuj|papaya|pineapple|kinnow|mausambi|guava|litchi|tamatar|aaloo|kanda|batata|bhindi|brinjal|sarson|alsi|linseed|sunflower seed|cotton seed|castor seed|rapeseed|rapeseed meal|groundnut kernel|peanut|moongfali|mungfali|de oiled cake|doc cake|rice bran|wheat bran|choker|bhusa|fodder|murgi dana|poultry feed|fish feed|shrimp feed|prawn feed|dog food|pet food|khali|guar|psyllium|isabgol|tobacco|bidi leaf|mushroom dried|instant coffee|energy drink powder|ration|kirana|grocery|groceries|food product|food grain|ghehu|gehoon|chaval|shakkar|mishri|dahlia|daliya|dhan|chana|urad|toor|til|gur|khand|poha|suji|rava|foodstuff".split("|"),
  "Chilled and frozen food": "frozen food|frozen snack|frozen paratha|frozen pea|frozen fruit|cuttlefish|octopus|lobster|surimi|salmon|tilapia|hilsa|ilish|egg white|table egg|beef|sausage|carcass|boneless|chicken leg|poultry meat|dahi|khoya|mawa|whipping cream|cream cheese|lassi|buttermilk|avocado|blueberry|angoor|cut flower|dragon fruit|fresh cut|fresh mushroom|thermocol box|cold chain|doodh|ready meal|squid|tuna|basa|rohu|pork|kiwi|kele|cherry".split("|"),
  Medicines: "ayurvedic|homeopathic|herbal medicine|dawaiyan|dawaai|medicament|formulation|active ingredient|paracetamol|ibuprofen|heparin|syringe|cannula|catheter|ppe kit|surgical glove|surgical mask|test kit|blood plasma|serum|reagent|ointment|inhaler|ampoule|veterinary medicine|nutraceutical|multivitamin|oral drop|hospital supplies|medical device|medical equipment|stent|pharma api|steroid|hormone|eye drop|cough syrup|dawa|ors sachet|vial".split("|"),
  "Petrol, diesel and fuel": "high speed diesel|aviation fuel|atf fuel|aviation turbine fuel|marine fuel|bunker fuel|vlsfo|ldo oil|propane|butane|ethanol blend|base oil|lube oil|lubricant|engine oil|transformer oil|gear oil|vg30|vg 30|vg 40|emulsion bitumen|dambar|daamar|mitti ka tel|petroleum product|gas oil|slack wax|mineral turpentine".split("|"),
  "Chemicals and hazardous goods": "lithium battery class 9|dap|npk|khad|khaad|yuria|uria|ammonium|calcium carbide|carbide|calcium carbonate|calcium chloride|sodium|potassium|sulphate|sulfate|chloride|silicate|stpp|borax|boric acid|citric acid|acetic acid|nitric acid|hydrochloric acid|hcl|phosphoric acid|phosphoric|oleum|formaldehyde|formalin|aniline|benzene|xylene|styrene|isopropyl|thinner|varnish|lacquer|epoxy|hardener|silicone|sealant|polyol|isocyanate|fungicide|weedicide|crop protection|agrochemical|agro chemical|refrigerant|r134a|oxygen cylinder|nitrogen|helium|carbon black|activated carbon|alum|detergent powder raw|labsa|sles|perfume|fragrance|aerosol|matchbox|safety match|fire cracker|crackers|patakha|detonator|sulphur lump|sulfur|bleaching powder|hydrogen peroxide|plasticizer|wax chemical|printing ink|tezaab|tejab".split("|"),
  "Coal, ore and minerals": "steam coal|coking coal|met coke|lignite|anthracite|coal fines|iron ore fines|iron pellet|ore pellet|ore fines|magnetite|hematite|ilmenite|rutile|zircon|graphite|fluorspar|magnesite|perlite|vermiculite|gbfs|gypsum powder|soapstone|sandstone|quartzite|marble block|granite block|granite slab|stone block|laterite|chromite|copper ore|zinc ore|zinc concentrate|lead ore|lead concentrate|nickel ore|phosphate rock|koyala|patthar|sangmarmar|namak industrial|industrial salt|china clay powder|bentonite powder|calcite|soda feldspar|slag|garnet sand|pumice stone".split("|"),
  "Cement and building material": "opc|ppc cement|opc 53|white cement|ready mix|tmt cement|aac block|fly ash brick|hollow block|eent|bajri|m sand|stone chips|chips stone|wall panel|partition board|mdf|particle board|laminate|sunmica|veneer|wooden flooring|false ceiling|wpc board|acp sheet|door frame|window frame|upvc window|toughened glass|float glass|washbasin|tap fitting|faucet|sanitary fitting|sanitaryware|roof tile|porcelain|vitrified|mosaic|insulation|rockwool|glass wool|waterproofing|geotextile|precast|kerb stone|sheets asbestos|asbestos sheet|construction material|building material|tiles and marble|plaster of paris|wall putty|bitumen sheet|manhole|shuttering ply|plyboard|gitti|reti|balu|commode".split("|"),
  "Edible oil and liquids": "groundnut oil|peanut oil|sesame oil|til oil|sarson ka tel|sarson tel|refined oil|rapeseed oil|canola oil|corn oil|cotton seed oil|cottonseed oil|rbd palmolein|palmolein|cpo|crude palm oil|crude degummed|fish oil|essential oil|khane ka tel|desi ghee|glycerine|glycerin|liquid glucose|corn syrup|fructose|sorbitol|whisky|whiskey|vodka|liquor|spirits drink|cold drink|packaged water|drinking water|water bottle|fruit juice|fruit pulp|mango pulp|tomato paste|tomato puree|concentrate juice|vinegar|soy sauce|milk liquid|latex".split("|"),
  "Garments and textiles": "tshirt|tee shirt|t shirts|pyjama|kurta|salwar|suit piece|dress material|lehenga|sari|dupatta|scarf|scarves|sweater|jacket|hoodie|blazer|school uniform|innerwear|undergarment|underwear|lingerie|legging|baby wear|kids wear|ladies wear|menswear|readymade|sportswear|workwear|sleeping bag textile|bedspread|quilt|razai|pillow|cushion cover|mattress cover|tapestry|dhurrie|doormat|tarpaulin|canvas|grey cloth|greige|viscose|rayon|nylon|acrylic|staple fibre|zipper|suti|resham|hosiery goods|non woven|gunny bag|jute bag|cotton bale|raw cotton|knitwear|embroidered|handloom|khadi|shawl|dhaga|stole|dari|felt roll|fibre|fiber".split("|"),
  "Electronics and valuables": "tablet device|desktop|keyboard|hard disk|ssd|ram module|semiconductor|pcb|circuit board|integrated circuit|telecom equipment|telecom tower equipment|set top box|cctv|security camera|headphone|earphone|earbud|smartwatch|home theatre|microwave|mixer grinder|juicer|dishwasher|geyser|water heater|room heater|vacuum cleaner|air cooler|deep freezer|freezer|ac units|split ac|iron press|induction cooktop|water purifier|ro purifier|bulbs|bulb|light fitting|tube light|street light|led|led panel|led display|led screen|projector|lithium battery|lithium ion|power bank|solar cell|solar module|pv panel|pv module|smart meter|gold bar|platinum|gemstone|precious stone|artificial jewellery|home appliance|white goods|consumer electronics|electrical goods|electrical item|playstation|gaming console|drone|modem|charger unit".split("|"),
  Livestock: "ghoda|ghode|ghodi|gaay|bhains|bhed|bhedh|murga|murgi|chuza|chicken live|live chicken|live bird|live fish|live animal|heifer|lamb live|live lamb|elephant|pet animal|pigeon|rabbit|janwar|jaanwar|bee hive|fish seed|shrimp larvae|breeding stock".split("|"),
  "Household and relocation goods": "house hold|household item|household stuff|home goods shifting|shifting of house|flat shifting|office shifting|office relocation|2bhk|3bhk|1bhk|gharelu saman|gharelu samaan|personal belongings|unaccompanied baggage|bed sofa|sofa|almirah|wardrobe|relocating|transfer of residence".split("|"),
  "Parcels and small shipments": "small packet|small parcel|courier packet|swatches|gift parcel|gift box|e commerce parcel|ecommerce order".split("|"),
  "Waste and scrap": "kabaad|kabadi|raddi|bhangar|used engine oil|waste oil|used tyre|used tire|scrap tyre|tyre scrap|tyre waste|metal scrap|iron scrap|shredded|old corrugated|pet flakes|plastic scrap|plastic flakes|regrind|battery scrap|cable scrap|wire scrap|e scrap|cotton waste|textile waste|old clothes|municipal waste|demolition|spent catalyst|hms scrap|ship breaking".split("|"),
  "General packed cargo": "sofa cover|chair|plastic chair|wooden furniture|table furniture|furnishing|glass bottle|glassware|thermos|tiffin|bucket|balti|plastic bucket|steel utensil|bartan|pressure cooker|cookware|cutlery|crockeries|home decor|decoration|artificial flower|candle|agarbatti|incense|incense stick|pooja item|idol|brassware|pottery|school bag|backpack|handbag|ladies purse|suitcase|sandal|slipper|chappal|joota|jute shoe|bicycle part|cycle part|brake|brake shoe|brake pad|brake disc|clutch|clutch plate|radiator|shock absorber|leaf spring|silencer|windshield|gasket|seal ring|o ring|v belt|conveyor belt|belt conveyor|rubber hose|rubber sheet|pvc pipe|pvc pipes|hdpe pipe|cpvc|plastic pipe|plastic sheet|plastic granules|polypropylene|polyethylene|hdpe|ldpe|lldpe|pp granules|pet preform|preform|pvc resin|packaging film|bopp|bopp film|stretch film|corrugated box|carton box|empty bottle|empty can|adhesive tape|kraft paper|paper roll|paper reel|tissue|tissue paper|diaper|sanitary napkin|sanitary pad|sanitizer|shampoo|toothpaste|cosmetic|beauty product|hair oil|lotion|cream cosmetic|toiletries|broom|jhadu|mop floor|notebook|exercise book|textbook|printed material|printed book|gym equipment|sports item|balloon|musical instrument|guitar|hardware|hardware item|tool kit|spanner|drill bit|door handle|electrical cable|power cable|copper cable|wire harness|mcb|garden tool|plastic item|plastic toy|plastic crate|empty crate|pallet wooden|exhibition goods return|stationery item|office supplies|promotional item|corporate gift|umbrella stand|raincoat|mosquito net|mosquito coil|coir mat|coir pith|cocopeat|wooden handicraft|wooden toy|marble handicraft|metal handicraft|carpet tile|bamboo|laundry soap|sabun|surf powder|washing powder|engineering item|machined component|machined part|bearing bush|casting part|granules|polymer|helmet|ladder|coir|football".split("|"),
  "Anything else": "statue|sculpture|painting|antique|art piece|artwork|trade fair|trade show|film equipment|shooting equipment|camera equipment film|aircraft engine|helicopter|wooden sleeper|sleeper wood|teak|teak log|sawn timber|lakdi|lakri|swimming pool|playground|prefabricated house|porta cabin|portable cabin|live plant|sapling|nursery plant|exhibit".split("|"),
};
const TRANSPORT = /^(truck|trailer|vehicle|bus|car|van|container|gaadi|gadi)$/;
/** Lower case words with single spaces. A dot stays only inside a number. */
export const norm = (s: string) => " " + s.toLowerCase().replace(/[^a-z0-9.\u0900-\u097f]+|\.(?!\d)|(?<!\d)\./g, " ").replace(/\s+/g, " ").trim() + " ";
export function has(hay: string, needle: string) { return norm(hay).includes(norm(needle)); }
/** The same word whether it is written as one or many. */
const single = (w: string) => (w.length > 3 ? w.replace(/(?<=ch|sh|ss|x)es$|(?<!s)s$/, "") : w);
const flat = (s: string) => ` ${norm(s).trim().split(" ").map(single).join(" ")} `;

/* ------------------------------ Spelling ------------------------------ */
/** One slip: a letter added, dropped, changed, or two swapped. */
function oneSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
/** Two neighbouring letters changed places: "onoin", "suagr". The only slip that is safe to put right in a five-letter word. */
const swapped = (a: string, b: string) => { const i = [...a].findIndex((c, k) => c !== b[k]); return i >= 0 && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2); };
/** Real places and words that sit one letter from a known one. They must never be "corrected". */
const LEAVE = new Set("rampur kanpur mundka udaipur jodhpur bilaspur indoor santo sangli tables castle machined package packages certain protect protects compute computes consume consumes pointer pointers border borders exchange german africans african sticker stickers bullets".split(" "));
const ALIASES: Record<string, string> = { jsr: "Jamshedpur", ctg: "Chattogram", blr: "Bengaluru", hyd: "Hyderabad", jea: "Jebel Ali (Dubai)", ccu: "Kolkata (Haldia)", "jebal ali": "Jebel Ali (Dubai)", "dar es salam": "Dar es Salaam", "nhava seva": "Mumbai (Nhava Sheva)", navasheva: "Mumbai (Nhava Sheva)", tirupur: "Coimbatore", dilli: "Delhi", "indira gandhi airport": "Delhi Airport", "new york city": "New York", "hcm city": "Ho Chi Minh City", hcmc: "Ho Chi Minh City", gurugram: "Delhi", "greater noida": "Delhi", vishakhapatnam: "Visakhapatnam", singapur: "Singapore" };
const PLACE_WORDS: { name: string; country: string; word: string; wide: boolean }[] = [
  ...LOCATIONS.flatMap(([name, country, , , , , aliases]) => [...new Set([...aliases, name.toLowerCase()])].map((a) => ({ name, country, word: norm(a).trim(), wide: a === country.toLowerCase() || ["uae", "uk"].includes(a) }))),
  ...Object.entries(ALIASES).map(([word, name]) => ({ name, country: LOCATIONS.find((l) => l[0] === name)?.[1] ?? "", word, wide: false })),
].filter((p) => LOCATIONS.some((l) => l[0] === p.name)).sort((a, b) => b.word.length - a.word.length);
const placeTokens = [...new Set(PLACE_WORDS.flatMap((p) => p.word.split(" ")).filter((w) => w.length >= 5))];
const cargoTokens = [...new Set(Object.values(CARGO_WORDS).flat().flatMap((w) => w.split(" ")).filter((w) => w.length >= 6)), "container", "containers", "quotation", "requirement"];
const placeStarts = new Set(PLACE_WORDS.map((p) => p.word.split(" ")[0])), fiveLetters = new Set([...placeTokens, ...Object.values(CARGO_WORDS).flat().flatMap((w) => w.split(" "))].filter((w) => w.length === 5));
const known = new Set([...placeTokens, ...cargoTokens, ...cargoTokens.map((w) => w + "s")]);
/** Codes that ports and airports are known by. Only capital letters count, because "del" and "bom" also start other words. */
const CODES: Record<string, string> = { INNSA: "Nhava Sheva", INBOM: "Mumbai", INMUN: "Mundra", INIXY: "Kandla", INMAA: "Chennai", INVTZ: "Visakhapatnam", INCCU: "Kolkata", INHAL: "Haldia", INCOK: "Kochi", INPRT: "Paradip", INDEL: "Delhi", INBLR: "Bengaluru", INHYD: "Hyderabad", INAMD: "Ahmedabad", INPNQ: "Pune", INLUH: "Ludhiana", INDER: "Dadri", BDDAC: "Dhaka", BDCGP: "Chattogram", NPKTM: "Kathmandu", LKCMB: "Colombo", SGSIN: "Singapore", MYPKG: "Port Klang", CNSHA: "Shanghai", VNSGN: "Ho Chi Minh City", AEJEA: "Jebel Ali", SADMM: "Dammam", SAJED: "Jeddah", OMSLL: "Salalah", KEMBA: "Mombasa", KENBO: "Nairobi", UGKLA: "Kampala", TZDAR: "Dar es Salaam", ZMLUN: "Lusaka", DJJIB: "Djibouti", ETADD: "Addis Ababa", ZADUR: "Durban", MZMPM: "Maputo", NGLOS: "Lagos", GHTEM: "Tema", EGPSD: "Port Said", DEHAM: "Hamburg", NLRTM: "Rotterdam", BEANR: "Antwerp", GBFXT: "Felixstowe", DEFRA: "Frankfurt", USNYC: "New York", USHOU: "Houston", USLAX: "Los Angeles", BRSSZ: "Santos", AUSYD: "Sydney", NSA: "Nhava Sheva", BOM: "Mumbai Airport", DEL: "Delhi Airport", MAA: "Chennai", COK: "Kochi", CCU: "Kolkata", FRA: "Frankfurt", DXB: "Dubai Airport", NBO: "Nairobi", JFK: "New York", RTM: "Rotterdam", HAM: "Hamburg", ANR: "Antwerp", FXT: "Felixstowe", MBA: "Mombasa", CMB: "Colombo", SIN: "Singapore", JED: "Jeddah", DMM: "Dammam" };
/** Phone shorthand and everyday Hindi written in full, so that every later step needs to know only one way of saying it. */
const SHORT: [RegExp, string][] = [
  [/\b(?:qoute|quoet|qute|qte|quot|kwote)\b/gi, "quote"], [/\b(?:qoutation|quotaion|quotaton)\b/gi, "quotation"], [/\b(?:urgnt|urgt|urjent|arjent)\b/gi, "urgent"], [/\breef?[ei]?rs?\b(?<!reefers?)/gi, "reefer"], [/\b(?:abt|aprx|appx|apx|lagbhag|karib|takriban)\b/gi, "approx"], [/\b(?:vsl|vssl)\b/gi, "vessel"], [/\b(?:frm|fm)\b/gi, "from"], [/\b(?:avl|avlbl|avbl|avlble|avail)\b/gi, "available"], [/\b(?:reqd|rqd)\b/gi, "required"], [/\b(?:rqmt|reqmt|reqmnt)\b/gi, "requirement"], [/\b(?:shpt|shipt|shpmt)\b/gi, "shipment"], [/\b(?:dlvry|delvry|delivry|dlv)\b/gi, "delivery"], [/\b(?:cntr|cntnr|contnr|cont|ctr)(s?)\b\.?/gi, "container$1"], [/\bplz+\b/gi, "pls"],
  [/(\d)\s*(?:tan|tann|tun|ton+e?s?)\b/gi, "$1 ton"], [/(\d)\s*(?:kilo|kelo)\b/gi, "$1 kg"], [/(\d)\s*(?:petiya+n?|peti|dibb[ae]|dibbo)\b/gi, "$1 boxes"], [/(\d)\s*(?:nag|adad)\b/gi, "$1 pcs"], [/(\d)\s*(?:bora|bore|boriya+n?|borey|katt[ae]|gunny)\b/gi, "$1 bags"], [/(\d)\s*(?:ganth|gaanth|gathri|gathan)\b/gi, "$1 bales"], [/(\d)\s*(?:dabb[ae]|dabbo)\b(?:\s*\(?\s*(20|40|45)\s*(?:ka|ke|wala|wale|ft|')?\s*\)?)?/gi, "$1 containers $2"],
];
/** People write "Delhi 2 Mumbai" and "rate 4 yarn". A number stays a number whenever something is being counted. */
const COUNTED = /^\s*(?:[a-z-]+\s+){0,3}?(?:x\b|nos?\b|units?|pcs|pieces?|tons?|tonnes?|mt|kgs?|kl|cbm|cartons?|ctns?|bags?|boxes|drums?|pallets?|plts?|bales?|rolls?|crates?|cases?|containers?|reefers?|fcl|teus?|trucks?|trailers?|vehicles?|gaadi|gadi|lorr\w+|wagons?|rakes?|days?|weeks?|hours?|lots?|shipments?|loads?|cars?|bus(?:es)?|machines?|tractors?|lakh|crore|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
function inFull(t: string): string {
  let s = t.replace(/\b[A-Z]{3}(?:[A-Z]{2})?\b/g, (w) => (Object.hasOwn(CODES, w) ? CODES[w] : w)); for (const [r, w] of SHORT) s = s.replace(r, w);
  return s.replace(/(?<=[A-Za-z]{3,}\s)2(?=\s+([A-Za-z]{3,}))/g, (m, w) => (placeStarts.has(w.toLowerCase()) ? "to" : m)).replace(/(?<=\b(?:rates?|quote|quotation|price|freight|charges?|cost|offer)\s)4(?=(\s+[a-z][^\d\n,.;]*))/gi, (m, rest) => (COUNTED.test(rest) ? m : "for"));
}
/** Put right plain spelling slips in long words. Short words are left alone, because one letter changes their meaning. */
export function respell(t: string): string {
  return inFull(t).replace(/\b[A-Za-z]{5}\b/g, (w) => { const l = w.toLowerCase(); return fiveLetters.has(l) ? w : [...fiveLetters].find((k) => k[0] === l[0] && k !== l && swapped(k, l)) ?? w; }).replace(/[A-Za-z]{6,}/g, (w) => {
    const l = w.toLowerCase(); if (known.has(l) || LEAVE.has(l)) return w;
    const fit = (list: string[]) => list.find((k) => k[0] === l[0] && oneSlip(l, k));
    return fit(placeTokens) ?? (l.length >= 7 && !/(?:ed|ing|ly)$/.test(l) ? fit(cargoTokens) ?? (l.endsWith("s") ? fit(cargoTokens.map((k) => k + "s")) : undefined) : undefined) ?? w;
  });
}

/* ------------------------------ Numbers ------------------------------ */
const ONES: Record<string, number> = { one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const HINDI: Record<string, number> = { ek: 1, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, saat: 7, aath: 8, nau: 9, das: 10, dus: 10, barah: 12, pandrah: 15, bees: 20, pachees: 25, tees: 30, chalis: 40, pachas: 50, sau: 100 };
const TIMES: Record<string, number> = { hundred: 100, sau: 100, thousand: 1000, hazaar: 1000, hazar: 1000, hajar: 1000, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, million: 1e6, crore: 1e7, crores: 1e7 };
const HINGLISH = /\b(hai|hain|bhejna|bhejne|bhejni|chahiye|bhai|bhaiya|maal|kitna|batao|bata|karo|raha|gaya|gayi|wale|kapda|bori|ko|ka|ki|mein)\b/i;
const tidyNumber = (n: number) => String(Math.round(n * 1000) / 1000);
/** Write every number the same way: "five" as 5, "1,20,000" as 120000, "2 lakh" as 200000, "1.5k MT" as 1500 MT. */
export function numerals(t: string): string {
  const indic = t.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/\d{1,3}(?:,\d{2,3})+(?!\d)/g, (m) => m.replaceAll(",", ""));
  const words: Record<string, number> = HINGLISH.test(t) ? { ...HINDI, ...ONES } : ONES, one = Object.keys(words).sort((a, b) => b.length - a.length).join("|"), times = Object.keys(TIMES).join("|");
  // "Do" is two in Hindi but also "give", as in "rate do", so it counts only before something countable.
  return (HINGLISH.test(t) ? indic.replace(/\bdo(?=\s+(?:lakh|hazaar|hazar|sau|ton|tonne|container|gaadi|gadi|truck|trailer|tractor|machine|bori|bag|carton|pallet|peti|dibb|nag\b|unit|bus|car\b|kl\b))/gi, "2") : indic)
    .replace(/\bhalf\s+a?\s*dozen\b/gi, "6").replace(/\b(\d+|a|one|two|three|four|five)\s+dozen\b/gi, (_, n) => String(12 * (Number(n) || ONES[n.toLowerCase()] || 1)))
    .replace(new RegExp(`\\b(?:${one}|${times}|a hundred)(?:[\\s-]+(?:and\\s+)?(?:${one}|${times}))*\\b`, "gi"), (m, at: number, all: string) => {
      const ws = m.toLowerCase().replace(/^a /, "1 ").split(/[\s-]+/).filter((w) => w !== "and");
      if (TIMES[ws[0]] && /\d\s*$/.test(all.slice(0, at))) return m; // "2 lakh" is handled below
      if (ws.length === 1 && ws[0] in TIMES) return m;
      let sum = 0, part = 0; for (const w of ws) { if (w === "1" || w in words) part += w === "1" ? 1 : words[w]; else if (TIMES[w] === 100) part = (part || 1) * 100; else { sum += (part || 1) * TIMES[w]; part = 0; } }
      return String(sum + part);
    })
    .replace(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${times})\\b`, "gi"), (_, n, w) => tidyNumber(Number(n) * TIMES[w.toLowerCase()]))
    .replace(/(\d+(?:\.\d+)?)\s?k\b(?=\s*[a-z])/gi, (_, n) => tidyNumber(Number(n) * 1000));
}

/* ------------------------------ Whole messages ------------------------------ */
const SIGN_OFF = /^\s*(?:(?:many |with )?(?:thanks|thank you|thanx|tks)?\s*(?:&|and|n)?\s*(?:best|warm|kind|warmest)?\s*(?:regards|rgds|wishes)|thanks|thank you|br|sincerely|yours (?:sincerely|faithfully|truly)|cheers|--+)\s*[,.!]*(?:\s*[-,]?\s*[\w ]{0,30})?$/i;
const HEAD = /^\s*\*?(from|sent|date|to|cc|bcc|subject|reply-to)\s*:\*?/i;
/** Split a message into what the sender wrote and what they quoted or forwarded, without greetings, headers and signatures. */
export function parts(t: string): { own: string; quoted: string } {
  const lines = t.replace(/\r/g, "").replace(/[\u00a0\u202f]/g, " ").split("\n"), own: string[] = [], quoted: string[] = [];
  let into = own, signed = false;
  for (let i = 0; i < lines.length; i++) {
    // A chat copied out of WhatsApp has the time and the sender's name before every message.
    const l = lines[i].replace(/^\s*\[?\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?,?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\.?)?\s*\]?\s*(?:-\s*)?[^:\n]{1,40}:\s?/i, "");
    if (/^\s*>/.test(l)) { const x = l.replace(/^[\s>]+/, ""); if (!HEAD.test(x)) quoted.push(x); continue; }
    if (/^\s*-{2,}\s*(forwarded message|original message)|^\s*begin forwarded message/i.test(l)) { into = quoted; signed = false; continue; }
    if (/^\s*on\b.{6,120}\bwrote:\s*$/i.test(l)) { into = quoted; signed = false; continue; }
    if (HEAD.test(l)) {
      let j = i; while (j < lines.length && HEAD.test(lines[j])) j++;
      const run = lines.slice(i, j).join("\n");
      // A form also has "From:" and "To:" lines. Mail headers come with a subject, a time sent or an address.
      if (j - i > 1 && /^\s*\*?from\s*:/im.test(run) && (/^\s*\*?(subject|sent)\s*:/im.test(run) || run.includes("@"))) { into = quoted; signed = false; const s = /^\s*\*?subject\s*:\*?\s*(?:(?:re|fw|fwd)\s*:\s*)*(.*)$/im.exec(run); if (s) quoted.push(s[1]); i = j - 1; continue; }
      if (/^\s*subject\s*:/i.test(l)) { into.push(l.replace(/^\s*subject\s*:\s*/i, "")); continue; }
    }
    if (signed && !/^\s*(ps|p\.s|note|nb)\b/i.test(l) && !/\b(ready|cargo|qty|quantity|commodity)\b/i.test(l)) continue;
    if (SIGN_OFF.test(l) && into.some((x) => x.trim())) { signed = true; continue; }
    into.push(l);
  }
  return { own: own.join("\n").trim(), quoted: quoted.join("\n").trim() };
}
const COL: [string, RegExp][] = [["unit", /^(uom|units? of measure|unit)$/], ["size", /container (type|size)|^(type|size|equipment)$/], ["desc", /item|commodity|product|cargo|description|material|goods|particular/], ["qty", /^(qty|quantity|nos?|count|pcs|pieces|units|no of units|number)\b/], ["weight", /weight|^(mt|kgs?|tons?|tonnes?)$|gross|net/], ["cartons", /cartons?|ctns?/], ["pallets", /pallets?/], ["volume", /cbm|volume|^m3$/], ["dims", /dimension|dims|l x w|lxwxh/], ["from", /^(from|pol|origin|loading|load port|port of loading|pickup)/], ["to", /^(to|pod|destination|discharge|port of discharge|delivery)/], ["ready", /ready|readiness|crd|date|laycan/]];
/** Turn rows pasted from a spreadsheet into plain sentences, so the rest of the reader needs only one way of reading. */
export function unTable(t: string): string {
  const lines = t.split("\n"), out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const sep = ["\t", "|", ",", ";"].find((s) => lines[i].split(s).length >= 3), split = (l: string) => l.replace(/^\s*\||\|\s*$/g, "").split(sep!).map((c) => c.trim());
    const heads = sep ? split(lines[i]) : [], cols = heads.map((h) => COL.find(([, r]) => r.test(h.toLowerCase().replace(/\s+/g, " ").trim()))?.[0]);
    const rows: string[][] = []; if (sep && heads.every((h) => h.length < 30 && !/^\d/.test(h)) && new Set(cols.filter(Boolean)).size >= 3) for (let j = i + 1; j < lines.length && split(lines[j]).length === heads.length && /\d/.test(lines[j]); j++) rows.push(split(lines[j]));
    if (!rows.length) { out.push(lines[i]); continue; }
    for (const r of rows) {
      const at = (k: string) => { const n = cols.indexOf(k); return n < 0 ? "" : r[n]; }, unitIn = (k: string) => { const h = heads[cols.indexOf(k)] ?? "", m = /\b(mt|kgs?|tons?|tonnes?|cbm|m3)\b/i.exec(h); return m ? m[1] : ""; }, num = (v: string) => /^[\d,.]+$/.test(v);
      const q = at("qty"), size = at("size"), amount = q ? (size && /20|40|45/.test(size) ? `${q} x ${size}` : num(q) ? `${q} ${at("unit") || unitIn("qty") || (/nos|pcs|piece|unit/i.test(heads[cols.indexOf("qty")]) ? "nos" : "")}` : q) : "";
      const bits = [[amount || (at("cartons") && `${at("cartons")} cartons`), /total/i.test(r.join(" ")) ? "in total" : at("desc")].filter(Boolean).join(" "), amount && at("cartons") && `${at("cartons")} cartons`, at("pallets") && `${at("pallets")} pallets`, at("weight") && `weight ${at("weight")} ${num(at("weight")) ? unitIn("weight") : ""}`, at("volume") && `volume ${at("volume")} ${num(at("volume")) ? "cbm" : ""}`, at("dims") && `size ${at("dims")} m`].filter(Boolean);
      out.push(`${bits.join(", ")}${at("from") ? ` from ${at("from")}` : ""}${at("to") ? ` to ${at("to")}` : ""}${at("ready") ? `, ready ${at("ready")}` : ""}.`);
    }
    i += rows.length;
  }
  return out.join("\n");
}

/* ------------------------------ Cargo ------------------------------ */
const CARGO_LIST = [...Object.entries(CARGO_WORDS), ...Object.entries(MORE_WORDS)].flatMap(([name, words]) => words.map((w) => ({ name, word: w, key: flat(w) })));
export function findCargoType(t: string): string | null {
  // "Not hazardous" and "used oil is not scrap" say what the cargo is not.
  const f = flat(respell(t).replace(/\b(?:not|non|no)[\s-]+(?:a\s+)?(?:hazardous|haz|dangerous|hazmat|chemicals?|frozen|chilled)\b/gi, " ")); let best: [number, string] | null = null;
  for (const { name, word, key } of CARGO_LIST) {
    const at = f.indexOf(key); if (at < 0) continue;
    const w = word;
    // "20 trucks to Africa" is cargo; "by truck" or "need a trailer" is the way it travels.
    if (name === "Trucks and vehicles" && TRANSPORT.test(w)) { if (!new RegExp(`\\b\\d+ (?:no |nos |unit |new |used |x |of |[a-z0-9]+ ){0,3}${w}\\b`).test(f) || new RegExp(`\\b(need|require|arrange|provide|chahiye) (?:a |\\d+ )?(?:[a-z0-9]+ ){0,2}${w} (for|to load|required)\\b`).test(f)) { if (!new RegExp(`${w} (from|to|se)\\b`).test(f) || new RegExp(`\\b(by|via|in|per|on|need|arrange) (a |the |\\d+ )?${w}`).test(f)) continue; } }
    // Container words, transport words and general goods only decide when nothing more exact is named.
    const weak = name === "Full containers" ? -30 : name === "General packed cargo" ? (/part$/.test(w) ? 6 : -12) : name === "Trucks and vehicles" && TRANSPORT.test(w) ? -14 : name === "Parcels and small shipments" || name === "Household and relocation goods" ? -2 : name === "Anything else" ? -10 : 0;
    const strong = /^(scrap|kabad|frozen|chilled|concentrate)$/.test(w) ? 9 : 0;
    const score = w.length + (w.includes(" ") ? 5 : 0) + weak + strong - at / 1000;
    if (!best || score > best[0]) best = [score, name];
  }
  // Named goods that are only general, sent in full containers, are a container load.
  if ((!best || best[1] === "General packed cargo" || (best[1] === "Household and relocation goods" && /furniture/.test(f) && !/household|relocat|personal effect/.test(f))) && (containers(numerals(t)).length || /\d\s*(?:(?:'|ft|feet|foot)\s*)?(?:fcl|teus?|feus?|containers?)\b/i.test(numerals(t)))) return "Full containers";
  return best?.[1] ?? null;
}
export function cargoWordsIn(t: string): string[] {
  const f = flat(t), hit = CARGO_LIST.filter((c) => f.includes(c.key)).map((c) => c.word);
  return [...new Set(hit)].filter((w) => !hit.some((o) => o !== w && ` ${o} `.includes(` ${w} `)));
}
/** Goods that people here would call different things, with the words used for each. Two loads naming different goods are two loads. */
const GOODS: [string, string, RegExp][] = ([
  ["tipper trucks", "vehicle", "tipper|dumper"], ["tractor heads", "vehicle", "tractor head|prime mover|truck head"], ["farm tractors", "vehicle", "tractor(?! head| trailer)"], ["buses", "vehicle", "buse?|minibuse?|coache"], ["light trucks", "vehicle", "light truck"], ["cars", "vehicle", "car|sedan|suv"], ["excavators", "vehicle", "excavator"], ["backhoe loaders", "vehicle", "backhoe|jcb"], ["bulldozers", "vehicle", "bulldozer"], ["forklifts", "vehicle", "forklift"], ["trailers", "vehicle", "trailer"], ["motorcycles", "vehicle", "motorcycle|motorbike|two wheeler"], ["ambulances", "vehicle", "ambulance"],
  ["steel coils", "steel", "coil"], ["steel bars", "steel", "tmt|rebar|sariya|saria|steel bar"], ["pipes", "steel", "pipe"], ["steel sheets", "steel", "steel sheet|sheet steel|galvani[sz]ed steel sheet|steel plate"], ["wire rods", "steel", "wire rod"], ["aluminium", "metal", "alumini?um"], ["copper", "metal", "copper"], ["zinc", "metal", "zinc"], ["billets", "steel", "billet"],
  ["transformers", "machine", "transformer"], ["textile machinery", "machine", "textile machin\\w*|loom"], ["boilers", "machine", "boiler"], ["presses", "machine", "hydraulic press|press machine|press"], ["generators", "machine", "generator(?! spare)|genset|dg set"], ["turbines", "machine", "turbine"], ["compressors", "machine", "compressor"],
  ["other rice", "grain", "non basmati|parboiled"], ["basmati rice", "grain", "(?<!non )basmati"], ["rice", "grain", "rice(?! flour| bran| husk)|chawal"], ["wheat", "grain", "wheat(?! flour| bran)|gehun?"], ["sugar", "grain", "sugar|cheeni|chini"], ["maize", "grain", "maize|corn"], ["soybean meal", "grain", "soy\\w* meal"], ["onions", "grain", "onion|pyaa?z"], ["flour", "grain", "flour|atta|aata|maida"], ["spices", "grain", "spice|masala"], ["tea", "grain", "tea"], ["pulses", "grain", "pulse|dal|lentil"],
  ["shrimp", "cold", "shrimp|prawn|jhinga"], ["meat", "cold", "meat|beef|mutton"], ["fish", "cold", "fish|machli"], ["grapes", "cold", "grape"], ["mangoes", "cold", "mango|mangoe"], ["ice cream", "cold", "ice cream"],
  ["tablets", "medicine", "tablet"], ["vaccines", "medicine", "vaccine"], ["insulin", "medicine", "insulin"], ["injections", "medicine", "injection"], ["diesel", "fuel", "diesel(?! generator)|hsd"], ["petrol", "fuel", "petrol|gasoline|motor spirit"], ["kerosene", "fuel", "kerosene"], ["bitumen", "fuel", "bitumen"],
  ["resin", "chemical", "resin"], ["caustic soda", "chemical", "caustic"], ["paint", "chemical", "paint"], ["urea", "chemical", "urea"], ["DAP fertiliser", "chemical", "dap"], ["acid", "chemical", "acid"], ["pesticides", "chemical", "pesticide"], ["methanol", "chemical", "methanol"],
  ["iron ore", "mineral", "iron ore"], ["coal", "mineral", "coal|koyla"], ["manganese ore", "mineral", "manganese"], ["bauxite", "mineral", "bauxite"], ["granite", "mineral", "granite"], ["marble", "mineral", "marble"], ["cement", "building", "cement"], ["clinker", "building", "clinker"], ["tiles", "building", "tile"], ["plywood", "building", "plywood"],
  ["palm oil", "oil", "palm oil"], ["sunflower oil", "oil", "sunflower oil"], ["soya oil", "oil", "soy\\w* oil"], ["mustard oil", "oil", "mustard oil"], ["molasses", "oil", "molasse"], ["shirts", "textile", "shirt"], ["socks", "textile", "sock"], ["shoes", "general", "shoe|footwear"], ["leather bags", "general", "leather bag|handbag|leather purse"], ["bed linen", "textile", "bed linen|bed ?sheet|linen"], ["yarn", "textile", "yarn"], ["towels", "textile", "towel"], ["fabric", "textile", "fabric"], ["curtains", "textile", "curtain"],
  ["solar inverters", "electronics", "solar inverter"], ["solar panels", "electronics", "solar panel|perc panel|pv module"], ["televisions", "electronics", "television|led tv|tv"], ["laptops", "electronics", "laptop"], ["mobile phone parts", "electronics", "mobile phone part"], ["mobile phones", "electronics", "mobile phone(?! part)|mobiles|smartphone"], ["network equipment", "electronics", "network equipment|router"], ["goats", "animal", "goat|bakri|bakre"], ["cattle", "animal", "cattle|cow|buffalo(?! meat| beef)"], ["sheep", "animal", "sheep"], ["horses", "animal", "horse"],
  ["furniture", "general", "furniture"], ["tyres", "general", "tyre|tire"], ["auto parts", "general", "auto(?:mobile|motive)? (?:spare )?part|auto(?:mobile|motive)? spare|auto component"], ["generator parts", "general", "generator spare part"], ["plastic goods", "general", "plastic"], ["handicrafts", "general", "handicraft"], ["hand tools", "general", "hand tool"], ["ceiling fans", "general", "ceiling fan"], ["toys", "general", "toy"], ["scrap", "waste", "scrap"], ["household goods", "household", "household"],
] as [string, string, string][]).map(([n, f, r]) => [n, f, new RegExp(` (?:${r})(?= )`)]);
export function goodsIn(t: string): string[] {
  const f = flat(respell(t)), out = GOODS.filter(([, , r]) => r.test(f)).map(([n]) => n);
  // "Rice" beside "basmati rice" is the same goods said twice.
  return out.filter((n) => !(n === "rice" && out.some((o) => /rice/.test(o) && o !== n)) && !(/^(tablets|injections)$/.test(n) && out.some((o) => /^(insulin|vaccines)$/.test(o))));
}

const PLAIN = new Set("a an the of for in on at to from and or with by per via is are be we need our your please quote rate rates freight pls new more total about around approx gross net weight qty quantity units unit nos no pcs pieces piece mt t ton tons tonne tonnes kg kgs quintals cbm kl litres ltr cartons carton ctn ctns pallets pallet bags bag bori drums drum containers container bales boxes cases loose bulk packed packing qnty ready delivery loading pickup pick up ex exw fob cif shipment consignment load cargo goods material urgent best price send move moving transport hai hain bhejna bhejne bhejni ka ki ke se ko tak export import size grade class hp each all running condition wants enquiry requirement any update movement freight wanted available goods still same reminder now can will must hc ft feet x fresh refined readymade farm light heavy driven drive flexitank flexi tanker tank reefer skid crate case piece slab injection tablet vial hello hi hey dear sir madam team regards thanks thank confirm kindly greetings good morning afternoon evening one client clients wants".split(" "));
/** The words right beside the goods, which often change what they are: "phone covers", "PVC pipes", "socks". Numbers, units and places are left out. */
export function detailsOf(t: string): { before: string[]; after: string[] } {
  // A new line or a new sentence is about something else: in "steel coils\nHello", hello says nothing about the coils.
  let f = flat(respell(t).replace(/\s*\n\s*|[!?;]\s|\.\s+(?=[A-Z])/g, " zzbreak ")).replaceAll(" zzbreak ", " | "); for (const p of PLACE_WORDS) f = f.replaceAll(flat(p.word), " | ");
  const before = new Set<string>(), after = new Set<string>(), keep = (w: string | undefined) => !!w && w.length > 2 && !/\d/.test(w) && w !== "|" && !PLAIN.has(w) && !MONTHS.includes(w.slice(0, 3)) && !GOODS.some(([, , r]) => r.test(` ${w} `));
  for (const [, , r] of GOODS) for (const m of f.matchAll(new RegExp(r.source, "g"))) {
    const b = f.slice(0, m.index + 1).trim().split(" ").slice(-2).reverse(), a = f.slice(m.index + m[0].length).trim().split(" ")[0];
    for (const w of b) { if (!keep(w)) break; before.add(w); } if (keep(a) && !/^(truck|lorry|vehicle)$/.test(a)) after.add(a);
  }
  return { before: [...before], after: [...after] };
}

/* ------------------------------ Places ------------------------------ */
export function findPlaces(t: string): { name: string; at: number; word: string }[] {
  const n = norm(respell(t)), out: { name: string; country: string; wide: boolean; at: number; word: string }[] = [], used: [number, number][] = [];
  for (const p of PLACE_WORDS) for (let at = n.indexOf(` ${p.word} `); at >= 0; at = n.indexOf(` ${p.word} `, at + 1)) {
    const end = at + p.word.length + 1; if (used.some(([a, b]) => at < b && end > a)) continue;
    used.push([at, end]); out.push({ ...p, at });
  }
  // "Nairobi, Kenya" is one place, not Nairobi and Mombasa.
  const kept = out.filter((p) => !(p.wide && out.some((o) => !o.wide && o.country === p.country)));
  return kept.sort((a, b) => a.at - b.at).map(({ name, at, word }) => ({ name, at, word }));
}
const FROM: [RegExp, number][] = [[/(pick ?up|collection|collect|ex ?works|exw|factory|warehouse|stuffing|lying|kept)( from| at| in| point| place| is)*$/, 6], [/(from|ex|origin|start(s|ing)? (at|from|in)|starting point)( port| city| the)?$/, 5], [/(pol|fob|fca|fas|port of loading|loading port|load port|loading|load)( from| at| in| port)*$/, 4], [/(ready|available|stock) (at|in)$/, 4]];
const TO: [RegExp, number][] = [[/(final delivery|final destination|door delivery|dap|ddp|consignee)( to| at| in)*$/, 7], [/(then|onward|further|finally) (ship |move |go |goes |deliver )?(to|for)$/, 7], [/(pod|destination|port of discharge|discharge port|discharge|unloading|delivery|deliver|delivered|cif|cfr|cnf|c f|cip|cpt)( port| to| at| in| is| city)*$/, 6], [/(to|till|upto|up to|towards)( port| the| city)*$/, 5], [/(for|bound for)$/, 3]];
export interface Route { origin: string | null; destination: string | null; via: string[]; others: string[] }
/** Which place is the start and which the end. Words around each place decide; two bare places in a row are read as start, then end. */
export function findRoute(t: string): Route {
  const spelled = respell(t), n = norm(spelled), places = findPlaces(t).map((p) => ({ ...p, end: p.at + p.word.length + 1 }));
  const role = places.map((p, i) => {
    const before = n.slice(Math.max(0, p.at - 40), p.at).trim(), after = n.slice(p.end, p.end + 26), prev = places[i - 1];
    if (/\b(via|through|thru|transit|transhipment|over|crossing)( at| in| port)?$/.test(before)) return { p, k: "via", w: 9 };
    let k = "", w = 0;
    for (const [r, s] of TO) if (new RegExp(`(?:^| )${r.source}`).test(before) && s > w) { k = "to"; w = s; }
    for (const [r, s] of FROM) if (new RegExp(`(?:^| )${r.source}`).test(before) && s > w) { k = "from"; w = s; }
    if (!k && / se$/.test(` ${before}`)) { k = "to"; w = 5; }
    if (/^ (se|say) /.test(after)) { k = "from"; w = 6; } else if (/^ (port )?(tak|bhejna|bhejne|bhejni|pahunchana|jana|jaana|ke liye) /.test(after)) { k = "to"; w = Math.max(w, 6); }
    if (!k && /^ (port |airport |city |icd )?(to|till|upto) /.test(after)) { k = "from"; w = 4; }
    // "Chakan, Pune" after "from": the second word only explains the first.
    if (!k && prev && prev.end >= p.at - 1 && prev.name === p.name) return { p, k: "again", w: 0 };
    return { p, k, w };
  });
  const top = (k: string) => role.filter((r) => r.k === k).sort((a, b) => b.w - a.w || a.p.at - b.p.at)[0]?.p.name ?? null;
  let origin: string | null = top("from"), destination: string | null = role.filter((r) => r.k === "to" && r.p.name !== origin).sort((a, b) => b.w - a.w || a.p.at - b.p.at)[0]?.p.name ?? null;
  const via = [...new Set(role.filter((r) => r.k === "via").map((r) => r.p.name))], bare = [...new Set(role.filter((r) => !r.k).map((r) => r.p.name))].filter((x) => x !== origin && x !== destination && !via.includes(x));
  // Places we do not know are kept in the sender's own words, so a person can choose the right one.
  const own = (cue: string) => { const m = new RegExp(`(?:^|[\\s,.:])(?:${cue})[\\s:]+((?:[A-Z][A-Za-z]+)(?: [A-Z][a-z]+)?)`, "gm"); for (const x of spelled.matchAll(m)) { const w = x[1].trim(); if (!NOT_PLACE.test(w) && !findPlaces(w).length && !findCargoType(w)) return w.slice(0, 40); } return null; };
  origin ??= own("from|From|FROM|Ex|ex|Origin|Pickup|POL|Pickup from"); destination ??= own("to|To|TO|Destination|POD|Delivery at|Delivery to");
  if (!origin) { const m = /(?:\bfrom\s+([a-z]{4,})\b|\b([a-z]{4,})\s+se\b)/i.exec(spelled), w = m?.[1] ?? m?.[2]; if (w && !NOT_PLACE.test(w) && !/^(here|there|them|start|first|last|both|side|where|which|different|various|multiple|week|month|either|tomorrow|today|jaldi|kahan|yahan|wahan)$/i.test(w) && !findPlaces(w).length && !findCargoType(w)) origin = w[0].toUpperCase() + w.slice(1).toLowerCase(); }
  if (!origin) { const m = /([A-Z][a-z]{3,}) (?:to|se) /.exec(spelled); if (m && destination && !NOT_PLACE.test(m[1]) && !findPlaces(m[1]).length && !findCargoType(m[1])) origin = m[1]; }
  // Towns that are not on our list are still understood in small letters, and kept as written so that a person can choose the nearest one that is.
  if (!origin || !destination) for (const m of spelled.matchAll(TOWN)) {
    const word = m[0][0].toUpperCase() + m[0].slice(1).toLowerCase(), before = spelled.slice(Math.max(0, m.index - 12), m.index), after = spelled.slice(m.index + m[0].length, m.index + m[0].length + 12); if (word === origin || word === destination || places.some((p) => p.word === m[0].toLowerCase())) continue;
    if (/\b(?:via|near)\s+$/i.test(before)) continue;
    if (!destination && (/(?:\bto|\btill|\bfor|-|>|→|\/)\s*$/i.test(before) || /^\s*(?:tak|bhejna|jana|pahuncha\w*)\b/i.test(after))) destination = word; else if (!origin && (/(?:\bfrom|\bex)\s+$/i.test(before) || /^\s*(?:to\b|se\b|-|>|→|\/)/i.test(after) || (!!destination && !bare.length))) origin = word;
  }
  if (!origin && !destination && bare.length === 2) { origin = bare[0]; destination = bare[1]; }
  else if (bare.length === 1 && !origin !== !destination) { if (!origin) origin = bare[0]; else destination = bare[0]; }
  const others = [...new Set(places.map((p) => p.name))].filter((x) => x !== origin && x !== destination && !via.includes(x));
  return { origin, destination, via, others };
}
/** Indian towns with factories, mills and markets that senders name, beyond the places the company serves. */
const TOWN = /\b(?:nashik|nasik|surat|vadodara|baroda|rajkot|jamnagar|morbi|bhavnagar|ankleshwar|vapi|silvassa|daman|bhopal|gwalior|jabalpur|ujjain|kanpur|lucknow|varanasi|agra|meerut|ghaziabad|moradabad|aligarh|bareilly|allahabad|prayagraj|gorakhpur|patna|ranchi|dhanbad|bokaro|durgapur|asansol|siliguri|rourkela|cuttack|bhubaneswar|sambalpur|bilaspur|bhilai|korba|vijayawada|guntur|nellore|tirupati|warangal|kurnool|salem|erode|karur|madurai|trichy|hosur|vellore|sivakasi|mysore|mysuru|hubli|belgaum|bellary|mangalore|mangaluru|thrissur|calicut|trivandrum|goa|kolhapur|solapur|aurangabad|sangli|satara|jalgaon|akola|amravati|amritsar|jalandhar|chandigarh|ambala|panipat|karnal|sonipat|rohtak|hisar|jodhpur|udaipur|kota|bikaner|ajmer|bhilwara|kishangarh|dehradun|haridwar|roorkee|rudrapur|baddi|jammu|srinagar|dibrugarh|agartala|imphal|shillong|bhiwandi|taloja|daund|gandhidham|bhuj|unnao)\b/gi;
const NOT_PLACE = /^(the|our|your|you|a|an|be|me|us|it|i|we|this|that|these|below|above|now|door|port|city|ship|send|move|quote|know|advise|check|confirm|arrange|follow|india|date|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|factory|plant|warehouse|mr|mrs|ms|sir|team|dear|client|any|all|road|sea|air|rail|works|stock)\b/i;

/* ------------------------------ Quantity ------------------------------ */
const blank = (m: string) => " ".repeat(m.length);
const U_WORD: [string, string][] = [["tonne", "metric ton(?:ne)?s?|m ?tons?|[dw]mts?|m\\.?t\\.?s?|tonnes?|tonn?es|tons?|tn|t"], ["kg", "kgs?|kilograms?|kilos?"], ["quintal", "quintals?|qtls?"], ["cubic metre", "cbm|m3|m³|cu\\.? ?m(?:tr|eter|etre)?s?|cubic met(?:re|er)s?"], ["kilolitre", "kls?|kilolit(?:re|er)s?"], ["litre", "lit(?:re|er)s?|ltrs?|lts?|l"], ["container", "containers?|contaners?|fcl|teus?|feus?"], ["carton", "cartons?|cartoons?|ctns?|crtns?|cartans?"], ["pallet", "pallets?|plts?|skids?"], ["FRT", "frt|freight tonn?e?s?"], ["head", "heads?|goats?|bakri|bakre|sheep|cattle|cows?|buffaloe?s?|horses?|chicks|ghod[ae]|gaay|bhains|bhed|murg[ia]|pigs?|calves|camels?"], ["unit", "units?|nos?\\.?|pcs|pieces?|numbers?"]];
const UNIT_RE = new RegExp(`^(?:\\s|-)*(?:approx\\.?\\s+|gross\\s+|net\\s+)?(?:${U_WORD.map(([, r], i) => `(?<u${i}>${r})`).join("|")})(?![a-z0-9])`, "i");
const NOUN = "tippers?|dumpers?|tractors?|trucks?|lorries|buses|bus|cars?|vans?|trailers?|vehicles?|excavators?|backhoes?|jcbs?|loaders?|road rollers?|pickups?|scooters?|bulldozers?|forklifts?|motorcycles?|ambulances?|transformers?|turbines?|boilers?|generators?|gensets?|compressors?|cranes?|machines?|presses|press machines?|reactors?";
const NOUN_RE = new RegExp(`^\\s*(?:x\\s+)?(?:(?!(?:from|to|for|in|of the|and|with|per|by|each|mt|kgs?|tons?|tonnes?|t|kl|cbm|cartons?|bags?|bori|days?|hours?|years?|percent|ready|nos?)\\b)[a-z0-9'/.-]+\\s+){0,4}?(${NOUN})\\b`, "i");
const PACKS = "bags?|bori|boriya|bories|sacks?|drums?|crates?|packages?|pkgs?|bales?|bundles?|cases?|boxes|barrels?|rolls?|reels?";
function containers(n: string): { q: number; at: number; end: number }[] {
  const out: { q: number; at: number; end: number }[] = [];
  for (const m of n.matchAll(/(?<![\d.x*×/-])(\d{1,3})\s*(?:(?:x|\*|×|nos?\.?|pcs|units?)\s*(?:of\s+)?|(?:fcl|reefers?|containers?|dry)\s+(?:of\s+)?(?:x\s*)?)(20|40|45)(?!\d|[.,]\d)\s*(?:'|’|ft|feet|foot|hc|hq|gp|dv|dc|rf|std|high cube|reefers?|containers?|fcl|\s)*(?!\s*(?:x|\*|×|cm|mm|m\b|mtr|inch|kgs?\b|mt\b|t\b|tons?\b|flat|trailer))/gi)) out.push({ q: Number(m[1]), at: m.index, end: m.index + m[0].length });
  return out;
}
export interface Amount { quantity: number; unit: string; at: number; end: number; low?: number; total?: boolean; extra?: boolean; loose?: boolean }
/** Hide every number that cannot be a quantity: phones, references, postal codes, times, money, sizes, power ratings and UN numbers. */
function onlyAmounts(t: string): string {
  const unitNext = `(?!\\s*(?:mt|tons?|tonnes?|kgs?|cbm|kl|cartons?|ctns?|units?|nos|pallets?|containers?|bags?)\\b)`;
  return t
    .replace(/[\w.+-]+@[\w.-]+|https?:\/\/\S+|www\.\S+/gi, blank).replace(/\b[A-Z]{4}\s?\d{6,7}\b/g, blank).replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z]\w{3}\b/g, blank).replace(/\b[A-Z]{2}[\s-]?\d{1,2}[\s-]?[A-Z]{1,3}[\s-]?\d{3,4}\b/g, blank)
    .replace(/\+\d[\d\s-]{7,}\d/g, blank).replace(/\b\d{5}[\s-]\d{5}\b|\b[6-9]\d{9}\b|\b0\d{2,4}[\s-]\d{3,4}[\s-]?\d{3,4}\b/g, blank)
    .replace(/\bUN\s?-?\d{4}\b/gi, blank).replace(/\b\d{1,2}[:.]\d{2}\s*(?:am|pm|hrs)\b|\b\d{1,2}:\d{2}\b|\b\d{3,4}\s*hrs\b|\b\d{1,2}\s*(?:am|pm)\b/gi, blank)
    .replace(new RegExp(`\\b(?:(?:ref(?:erence)?|po|p\\.o\\.|invoice|inv|seal|hsn?|utr|imo|zip|pin|pincode|plot|sector|suite|phone|tel|mob|ph|licen[cs]e|iec|gst(?:in)?|pan|awb|bl)\\b[\\s.:#-]*(?:code|no\\.?|number|bill)?|(?:order|bill|quote|booking|office|flat|floor|vehicle|truck|container|shipping bill)\\s*(?:no\\b\\.?|number|#)|(?:qt|en|ld|bk)-)[\\s.:#-]*(?=[A-Z0-9/-]*\\d)[A-Z0-9][A-Z0-9/-]*(?:\\s\\d{4,})*${unitNext}`, "gi"), blank)
    .replace(/(?:₹|\brs\.?|\binr|\busd|\beur|\bgbp|\baed|\$|€)\s*\d[\d,]*(?:\.\d+)?/gi, blank).replace(/\b\d[\d,]*(?:\.\d+)?\s*(?:usd|inr|rupees|rs|dollars?|\/-)(?![a-z])/gi, blank)
    .replace(/\d+(?:\.\d+)?\s*(?:mm|cm|mtrs?|m|ft|'|inch(?:es)?)?\s*[x×*]\s*\d+(?:\.\d+)?\s*(?:mm|cm|mtrs?|m|ft|'|inch(?:es)?)?\s*[x×*]\s*\d+(?:\.\d+)?\s*(?:mm|cm|mtrs?|meters?|m|ft|inch(?:es)?)?/gi, blank)
    .replace(/\b\d+(?:\.\d+)?\s*-?\s*(?:hp|kva|mva|kw|mw|kv|w|watts?|v|seater|seats?|wheeler|wheels?|wheel|mm|cm|inch(?:es)?|%|percent|cft|sqft|bhk|days?|hours?|hrs|years?|minutes?|km|kms|°|deg(?:rees)?)(?![a-z])/gi, blank).replace(/\b[2468]x[24]\b/gi, blank)
    .replace(/-?\d+(?:\.\d+)?\s*(?:to|-)?\s*-?\d*\s*°?\s*c\b/gi, blank)
    .replace(/\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/g, blank);
}
export function findAmounts(text: string): Amount[] {
  const t = onlyAmounts(text), out: Amount[] = [];
  for (const c of containers(t)) out.push({ quantity: c.q, unit: "container", at: c.at, end: c.end });
  for (const m of t.matchAll(/(?<![\w.,])(\d+(?:\.\d+)?)(?:\s*(?:-|to|–)\s*(\d+(?:\.\d+)?))?(?![\d.]*\d)/gi)) {
    if (out.some((o) => o.unit === "container" && m.index < o.end && m.index + m[0].length > o.at)) continue;
    const range = !!m[2] && Number(m[1]) * 5 >= Number(m[2]) && !/\b(?:lot|item|no|sr|enquiry|batch|part)\.?\s*$/i.test(t.slice(Math.max(0, m.index - 12), m.index)), low = range ? Number(m[1]) : undefined, n = Number(m[2] ?? m[1]), from = m.index + m[0].length, after = t.slice(from), before = t.slice(Math.max(0, m.index - 32), m.index); if (!(n > 0) || (low != null && low >= n)) continue;
    const u = UNIT_RE.exec(after), noun = NOUN_RE.exec(after); let unit = "", end = from;
    if (u?.groups) { unit = U_WORD[Object.entries(u.groups).find(([, v]) => v)![0].slice(1) as unknown as number][0]; end = from + u[0].length; } else if (noun) { unit = "unit"; end = from + noun[0].length; }
    const ahead = /(?:^|[\n,;(])\s*(cartons?|ctns?|pallets?|containers?|units?)\s*[:=-]?\s*$/i.exec(before);
    // "20 feet container" is a size, not twenty containers.
    if (/^(20|40|45)$/.test(m[1]) && !m[2] && /^\s*(?:'|’|ft|feet|foot|hc|hq)/i.test(after)) continue;
    if (!unit && ahead) { const g = UNIT_RE.exec(ahead[1]); if (g?.groups) unit = U_WORD[Object.entries(g.groups).find(([, v]) => v)![0].slice(1) as unknown as number][0]; }
    if (!unit) { const far = /^\s+(?!(?:from|to|for|in|and|with|per|by|each|ready)\b)[a-z-]{3,}(?:\s+(?!(?:from|to|for|in|and|with|per|by|each|ready)\b)[a-z-]{3,})?\s+(cartons?|ctns?|pallets?|containers?)\b/i.exec(after); if (far) { unit = /^c(?:arton|tn)/i.test(far[1]) ? "carton" : /^p/i.test(far[1]) ? "pallet" : "container"; end = from + far[0].length; } }
    const label = /(?:qty|quantity|no\.? of (?:units|vehicles|containers|heads?)|total (?:units|quantity|qty))\s*(?:is|of)?\s*[:=.-]?\s*$/i.test(before);
    if (!unit) { if (label) out.push({ quantity: n, unit: "", at: m.index, end, loose: true }); continue; }
    const rest = t.slice(end), weighs = ["tonne", "kg", "quintal", "litre", "kilolitre", "cubic metre"].includes(unit);
    // "5 l x 3 w" and "1 no" on their own are not amounts.
    if (/^(?:no|l)$/i.test(u?.[0].trim() ?? "") && !/^\s*[a-z]/i.test(rest)) continue;
    if (unit === "unit" && u && /^\s*(?:of\s+)?(?:cartons?|ctns?|containers?|pallets?|goats?)\b/i.test(rest)) { const real = UNIT_RE.exec(rest.replace(/^\s*of/i, "")); if (real?.groups) unit = U_WORD[Object.entries(real.groups).find(([, v]) => v)![0].slice(1) as unknown as number][0]; }
    if (/\b(instead of|not|against|minus|earlier|previously|was)\s*$/i.test(before)) continue;
    // "A 58 ton transformer" is one machine, not 58 tonnes of cargo to count.
    if (weighs && /\b(?:a|an|1)\s+$/i.test(before) && new RegExp(`^\\s*(?:power |hydraulic |textile )?(?:transformer|turbine|boiler|generator|genset|compressor|crane|machine|press|reactor|excavator)\\b`, "i").test(rest) && !/^\s*press\b.{0,20}\d/i.test(rest)) { out.push({ quantity: 1, unit: "unit", at: m.index, end }); continue; }
    if (weighs) {
      // The weight of one bag, one piece or one trip is not the size of the load.
      if (new RegExp(`^[^\\S\\n]*(?:/(?!\\s*\\d)|per|each|a piece|ki |ke |har |wali|(?:hdpe |jute |pp |net |paper )?(?:${unit === "kg" ? PACKS : "bags?|bori"}|packing)\\b(?!\\s*(?:of\\s+)?\\d))`, "i").test(rest)) continue;
      if (/\b(per|each|heaviest(?: piece| coil| package| part)?(?: is| of)?|max(?:imum)?(?: piece| coil)?(?: is| of)?|piece(?: weight)?(?: is| of)?|of)\s*[:=-]?\s*$/i.test(before) && !/\b(quantity|qty|total|shipment|load|lot|movement|order|requirement|consignment|weight) of\s*$/i.test(before) && !(/\bof\s*$/i.test(before) && !new RegExp(`(?:${PACKS}|pieces?|coils?)\\s+of\\s*$`, "i").test(before))) continue;
      // "7 ton truck" and "400 ton press" describe the machine.
      if (/^\s*(?:capacity|payload|class|(?:light |heavy |new |used )*(?:trucks?|tippers?|dumpers?|trailers?|cranes?|press|forklifts?|vehicles?|gaadi|gadi|lorr))/i.test(rest)) continue;
    }
    out.push({ quantity: n, low, unit, at: m.index, end, total: /\b(total|totall?ing|overall|altogether|aggregate|in all)\b[^\d\n]{0,18}$/i.test(before) || /^\s*(?:in total|total)\b/i.test(rest), extra: unit === "unit" && /\b(?:with|also|along with|plus)\s*$/i.test(before) });
  }
  // "800 bags of 50 kg" states the weight exactly.
  const bag = new RegExp(`(\\d+)\\s*(?:[a-z]+\\s+){0,2}?(?:${PACKS})\\b[^\\d\\n]{0,24}?(\\d+(?:\\.\\d+)?)\\s*(?:kgs?|kilos?)\\b(?!\\s*(?:gross|net|total))`, "i").exec(t), bag2 = new RegExp(`(\\d+)\\s*(?:x|nos?|pcs)?\\s*(?:of\\s*)?(\\d+(?:\\.\\d+)?)\\s*(?:kgs?|kilos?)\\s*(?:${PACKS})\\b`, "i").exec(t), b = bag2 ?? bag;
  // "45 boxes, 380 kg" gives the weight of them all. Only bags of an everyday size, or words such as "of" and "each", say it is the weight of one.
  const one = !!b && (b === bag2 || /\b(?:of|each|per|every|x|@|a|ka|ki|ke|wali|wale|in)\b|[@x×*\/(]/i.test(b[0].replace(/^\d+\s*[a-z]+/i, "")) || /^\s*(?:\/|each|per|ka|ki|ke|wal[aei]|a (?:bag|box|drum)|(?:bags?|packing|packs?)\b)/i.test(t.slice(b.index + b[0].length)) || (/bag|bori|sack/i.test(b[0]) && Number(b[2]) <= 100));
  if (b && one && !out.some((o) => UNITS[o.unit]?.family === "weight" && o.at !== b.index && !(o.at >= b.index && o.at < b.index + b[0].length)) && Number(b[2]) <= 1500) { const inside = (o: Amount) => o.at >= b.index && o.at < b.index + b[0].length; for (let i = out.length - 1; i >= 0; i--) if (inside(out[i])) out.splice(i, 1); out.push({ quantity: Math.round(Number(b[1]) * Number(b[2])) / 1000, unit: "tonne", at: b.index, end: b.index + b[0].length }); }
  return out.sort((a, b) => a.at - b.at);
}
/** The amount that answers "how much is there to move", given what the cargo is. */
export function mainAmount(all: Amount[], type: string | null): Amount | null {
  const c = CARGO_TYPES.find((x) => x.name === type), fam = c && UNITS[c.unit].family, vehicles = type === "Trucks and vehicles";
  const list = all.map((a) => (a.loose ? (c && fam === "count" ? { ...a, unit: c.unit } : null) : a)).filter((a): a is Amount => !!a && !(a.extra && !vehicles));
  const fit = (a: Amount) => { const f = UNITS[a.unit].family; if (c) { if (f === fam && (f !== "count" || a.unit === c.unit)) return 9; if (fam === "freight" && a.unit === "unit") return 8; if (fam === "volume" && f === "weight") return 5; } return a.unit === "container" ? 6 : a.unit === "unit" ? (vehicles ? 9 : 5) : a.unit === "head" ? 5 : f === "weight" ? 4 : a.unit === "carton" || a.unit === "pallet" ? 3 : 2; };
  const best = list.filter((a) => a.unit !== "unit" || vehicles || !c || c.unit !== "tonne" || !list.some((o) => o.unit !== "unit")).sort((a, b) => fit(b) - fit(a) || a.at - b.at)[0]; if (!best) return null;
  const total = list.filter((a) => a.total && a.unit === best.unit && a.quantity >= best.quantity).sort((a, b) => b.quantity - a.quantity)[0];
  return total ?? best;
}
export function findQuantity(t: string): { quantity: number; unit: string } | null {
  const a = mainAmount(findAmounts(dropTransport(numerals(respell(t)))), findCargoType(t)); return a && { quantity: a.quantity, unit: a.unit };
}
/** Trucks that are asked for to carry the cargo are not the cargo. */
export function dropTransport(n: string): string {
  const type = findCargoType(n); if (type === "Trucks and vehicles") return n;
  return n.replace(/\b\d+(?=\s+(?:[a-z0-9-]+\s+){0,2}(?:trucks?|trailers?|tankers?|gaadi|gadi|vehicles?|lorr\w+|wagons?|rakes?)\b)/gi, blank);
}
/** Packages of any kind, counted. */
export function findPackages(n: string): number | null { const m = new RegExp(`(?<![\\d.,/-])(\\d+)\\s*(?:nos?\\.?\\s*)?(?:of\\s+)?(?:(?!(?:kgs?|kilos?|mt|tons?|tonnes?|t|g|gm|ltrs?|litres?|l|ml|x|to|in|cbm|kl)\\b)[a-z]+\\s+){0,1}?(?:${PACKS}|cartons?|ctns?|pallets?|plts?)\\b`, "i").exec(onlyAmounts(n)) ?? /no\.? of (?:packages|pkgs|cartons|bags)\s*[:=-]?\s*(\d+)/i.exec(n); return m ? Number(m[1]) : null; }

/* ------------------------------ Dates ------------------------------ */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
export interface When { at: number; end: number; d: string; role: "ready" | "deliver" | "arrive" | "none" | "ignore" }
/** Every date in a message with what it is for. Vague times such as "next month" are left out on purpose. */
export function findWhen(text: string, now: Date | string = new Date()): When[] {
  const base = typeof now === "string" ? new Date(`${now.slice(0, 10)}T00:00:00Z`) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), t = text, out: { at: number; end: number; d: string }[] = [];
  const free = (at: number, end: number) => !out.some((o) => at < o.end && end > o.at), put = (at: number, end: number, x: Date) => { if (free(at, end)) out.push({ at, end, d: x.toISOString().slice(0, 10) }); };
  const add = (m: RegExpMatchArray, y: number, mo: number, d: number) => { const x = new Date(Date.UTC(y, mo, d)); if (x.getUTCDate() === d && x.getUTCMonth() === mo) put(m.index!, m.index! + m[0].length, x); };
  const Y = base.getUTCFullYear(), guess = (mo: number, d: number) => (Date.UTC(Y, mo, d) < +base - 45 * 864e5 ? Y + 1 : Y), year = (y: string | undefined, mo: number, d: number) => (y ? (y.length < 3 ? 2000 + +y : +y) : guess(mo, d)), mon = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()), plus = (n: number) => new Date(+base + n * 864e5);
  for (const m of t.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(m, +m[1], +m[2] - 1, +m[3]);
  for (const m of t.matchAll(/(?<![\d./-])(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?![\d/-]|\.\d)/g)) add(m, year(m[4], 0, 1), +m[3] - 1, +m[1]);
  const yr = "(?:[\\s,.'-]*(20\\d{2}|2[6-9]|3[0-5])(?!\\d|\\s*(?:mt|t|tons?|tonnes?|kgs?|nos|units?|x|cartons?|cbm|kl|containers?|pallets?|bags?)\\b))?", th = "(?:st|nd|rd|th)?";
  // "20-25 January" and "from 3 to 8 Feb" start on the first day.
  for (const m of t.matchAll(new RegExp(`(?<![\\d.])(\\d{1,2})${th}\\s*(?:-|to|–|/)\\s*(\\d{1,2})${th}\\s*(?:of\\s+)?${MON}\\b\\.?${yr}`, "gi"))) if (+m[1] < +m[2]) add(m, year(m[4], mon(m[3]), +m[1]), mon(m[3]), +m[1]);
  for (const m of t.matchAll(new RegExp(`(?<![\\d.])(\\d{1,2})${th}[\\s-]*(?:of\\s+)?${MON}(?![a-z])\\.?${yr}`, "gi"))) add(m, year(m[3], mon(m[2]), +m[1]), mon(m[2]), +m[1]);
  for (const m of t.matchAll(new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})${th}(?!\\d|\\s*(?:units|tonnes|mt|tons|x|nos|cartons)\\b)(?:,?\\s*(20\\d{2}))?`, "gi"))) add(m, year(m[3], mon(m[1]), +m[2]), mon(m[1]), +m[2]);
  const last = (mo: number, y: number) => new Date(Date.UTC(y, mo + 1, 0));
  for (const m of t.matchAll(new RegExp(`\\b(?:(?:end|last week) (?:of )?${MON}|${MON}[\\s-]end|end[\\s-]${MON})\\b${yr}`, "gi"))) { const mo = mon(m[1] ?? m[2] ?? m[3]); put(m.index, m.index + m[0].length, last(mo, m[4] ? year(m[4], mo, 28) : guess(mo, 28))); }
  for (const m of t.matchAll(new RegExp(`\\b(?:mid|middle of)[\\s-]*${MON}\\b${yr}`, "gi"))) { const mo = mon(m[1]); add(m, year(m[2], mo, 15), mo, 15); }
  for (const m of t.matchAll(/\b(?:end of (?:the |this )?month|month[\s-]end)\b/gi)) put(m.index, m.index + m[0].length, last(base.getUTCMonth(), Y));
  // A day without a month is the next time that day comes.
  for (const m of t.matchAll(/\b(\d{1,2})(?:(?:st|nd|rd|th)\b(?!\s*(?:floor|lot|shipment|time|enquiry|week|reminder|gear|vehicle|truck|container|street|road|cross|main))|\s*(?:tarikh|taarikh|tareekh))/gi)) { const d = +m[1]; if (d < 1 || d > 31) continue; for (let k = 0; k < 3; k++) { const x = new Date(Date.UTC(Y, base.getUTCMonth() + k, d)); if (x.getUTCDate() === d && +x >= +base) { put(m.index, m.index + m[0].length, x); break; } } }
  // "20/01" is a date only in two-digit form or beside a word such as ready.
  for (const m of t.matchAll(/(?<![\d./x-])(\d{1,2})\/(\d{1,2})(?![\d/x]|\s*(?:mm|inch|"))/g)) if ((m[1].length === 2 && m[2].length === 2) || /\b(ready|rdy|crd|on|by|from|date|load\w*|available)\s*:?\s*$/i.test(t.slice(Math.max(0, m.index - 16), m.index))) add(m, guess(+m[2] - 1, +m[1]), +m[2] - 1, +m[1]);
  for (const m of t.matchAll(/\b(day after tomorrow|parso|parson|tomorrow|tmrw|tmr|kal|today|aaj)\b/gi)) { const w = m[1].toLowerCase(); put(m.index, m.index + m[0].length, plus(/^(day|parso)/.test(w) ? 2 : /^(tom|tm|kal)/.test(w) ? 1 : 0)); }
  for (const m of t.matchAll(new RegExp(`\\b(next|coming|this)?\\s*(${DAYS.join("|")}|mon|tue|tues|wed|thu|thurs|fri|sat)\\b`, "gi"))) {
    const day = DAYS.findIndex((x) => x.startsWith(m[2].toLowerCase().slice(0, 3))), today = base.getUTCDay(), ahead = (day - today + 7) % 7 || 7;
    // Said on a Monday, "next Friday" may mean this week or the week after, so a person should ask.
    if (/next/i.test(m[1] ?? "") && today !== 0 && ahead + today <= 7 && ahead !== 7) continue;
    put(m.index, m.index + m[0].length, plus(ahead));
  }
  for (const m of t.matchAll(/\b(?:in|after|within)\s+(\d{1,2})\s+days?\b/gi)) put(m.index, m.index + m[0].length, plus(+m[1]));
  for (const m of t.matchAll(/\b(?:ready|available|loading|dispatch|pick ?up)\s*[:-]?\s*(now|immediate(?:ly)?|asap|ex[- ]stock)\b|\b(?:ready stock|immediate (?:loading|dispatch|pick ?up))\b/gi)) put(m.index, m.index + m[0].length, plus(0));
  const DELIVER = /\b(deliver(?:y|ed)?(?: is)?(?: required| needed| expected)?(?: by| before| on| date)|(?:must|should|to|has to|need to) (?:reach|arrive|be delivered)|(?:eta|arrival) (?:wanted|needed|required)(?: by)?|on[- ]?site (?:by|before)|required (?:at site )?(?:by|before)|needed (?:by|before)|final delivery|reach(?:es|ing)? (?:by|before)|arrival|deadline|delivery)\b/gi;
  const READY = /\b(read(?:y|iness)|redy|rdy|crd|avail\w*|laycan|load(?:ing|s|ed)?|stuffing|pick(?: ?up)?|collection|dispatch|moving|travel|taiyar|start\w*|shipment date|date|etd|from)\b/gi, ARRIVE = /\b(eta|expected|will reach|reach(?:ing|es)?|arriv\w*|landing|pahunch\w*|berth\w* (?:expected|on)|revised to)\b/gi;
  const IGNORE = /\b(dated|valid\w*|until|invoice|ref|expir\w*|closed|last|previous\w*|quoted|yesterday|sailed|(?:ship(?:ped|ment)?|dispatch\w*) (?:by|before)|overdue|open(?:s|ed)?|sent|wrote|call\w*|discuss\w*|confirm\w*|reply|revert|tell|meet\w*)\b|\b(?:rate|quote|price|number|offer|quotation)s?(?: by| before)?\s*$/gi;
  const final = (s: string, r: RegExp) => { let p = -1; for (const m of s.matchAll(r)) p = m.index + m[0].length; return p; };
  const sorted = out.sort((a, b) => a.at - b.at);
  return sorted.map((o, i) => {
    const from = Math.max(o.at - 60, sorted[i - 1]?.end ?? 0), cut = Math.max(t.lastIndexOf("\n", o.at - 1), t.lastIndexOf(". ", o.at - 1), t.lastIndexOf(";", o.at - 1)) + 1, before = t.slice(Math.max(from, cut), o.at), after = t[o.end - 1] === "." ? "" : (/^[^\n.;]{0,26}/.exec(t.slice(o.end)) ?? [""])[0];
    // The end of a range such as "5 Feb to 12 Feb" is not a second date for the load.
    if (i && /^\s*(?:to|-|–|till|until|and)\s*$/i.test(t.slice(sorted[i - 1].end, o.at))) return { ...o, role: "ignore" as const };
    const marks = ([["deliver", final(before, DELIVER)], ["ready", final(before, READY)], ["arrive", final(before, ARRIVE)], ["ignore", final(before, IGNORE)]] as [When["role"], number][]).sort((a, b) => b[1] - a[1]);
    const own = t.slice(o.at, o.end);
    if (/ready|available|loading|dispatch|pick|immediate/i.test(own)) return { ...o, role: "ready" as const };
    if (/^\s*(?:tak|se pehle)\b/i.test(after) && marks[0][1] < 0) return { ...o, role: "ignore" as const };
    if (/^\s*(?:ko\s+)?(?:maal\s+)?(?:ready|rdy|redy|taiyar|loading|stuffing|laycan|onwards?|pickup)\b/i.test(after)) return { ...o, role: "ready" as const };
    return { ...o, role: marks[0][1] >= 0 ? marks[0][0] : "none" as const };
  });
}
export function findDates(t: string, now: Date | string = new Date()): string[] { return [...new Set(findWhen(t, now).map((x) => x.d))]; }
export function plural(n: number | null | undefined, unit: string) { return Number(n) === 1 ? (unit === "FRT" ? "FRT" : unit) : UNITS[unit]?.plural ?? unit; }
const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
export const qty = (n: number, unit: string) => `${nf.format(n)} ${plural(n, unit)}`;
/** "100 to 150 units, not confirmed" until a person confirms the real quantity. */
export function quantityText(l: { qty_confirmed?: number | null; qty_min?: number | null; qty_max?: number | null; unit: string }) {
  if (l.qty_confirmed != null) return qty(l.qty_confirmed, l.unit);
  if (l.qty_min == null) return "Quantity not known";
  return l.qty_min === l.qty_max ? qty(l.qty_min, l.unit) : `${nf.format(l.qty_min)} to ${qty(l.qty_max!, l.unit)}, not confirmed`;
}
/** Convert between units of the same family only. Weight and volume are never guessed from each other. */
export function convert(n: number, from: string, to: string): number | null {
  const a = UNITS[from], b = UNITS[to];
  if (!a || !b || (a.family !== b.family && from !== to) || (a.family === "count" && from !== to)) return null;
  return (n * a.factor) / b.factor;
}
export { STAGE_LABEL };

/** The temperatures a load must stay between. What was agreed for this load comes first; the cargo type's own range is only the fallback. One agreed temperature may drift 3 degrees either way. */
export function holdRange(agreed: unknown, min: number | null, max: number | null): { temp_min: number | null; temp_max: number | null } {
  const t = String(agreed ?? "").replace(/[−–—]/g, "-").replace(/minus\s*/gi, "-"), n = [...t.matchAll(/(?<![\d.])([-+]?)\s?(\d+(?:\.\d+)?)/g)].map((m, i, all) => {
    // In "2-8" the dash joins two numbers. In "-18" or "-20 to -18" it is a minus sign.
    const joins = i > 0 && m[1] === "-" && /^\s*(?:°?\s*c)?\s*$/i.test(t.slice(all[i - 1].index + all[i - 1][0].length, m.index)); return (m[1] === "-" && !joins ? -1 : 1) * Number(m[2]);
  }).filter((x) => x >= -100 && x <= 100);
  if (n.length === 2) return { temp_min: Math.min(...n), temp_max: Math.max(...n) };
  if (n.length === 1) return { temp_min: n[0] - 3, temp_max: n[0] + 3 };
  return { temp_min: min, temp_max: max };
}

/** A few words that name the cargo, for titles: "137 MT steel coils from Raipur to Colombo, ready 9 Jan" becomes "Steel coils". */
export function shortCargo(text: string | null | undefined): string {
  let t = String(text ?? "").split(/\s*(?:\n|;|\bAlso in this message\b|\bAlso I\b)/i)[0].replace(/\s+/g, " ").trim();
  t = t.split(/[,.]?\s+(?:from\s+\p{Lu}|ex\s+\p{Lu}|to\s+\p{Lu}|for (?:delivery|shipment|export)|ready\b|deliver(?:y|ed)? (?:by|to|at)|pick ?up\b|needed by|required by|available (?:from|on))/u)[0];
  const bare = t.replace(/^(?:about |approx\.? |around )?[\d.,]+(?!\s*(?:ft|feet|foot|mm|cm|inch)\b)\s*(?:x\s*)?(?:mts?|metric tonnes?|tonnes?|tons?|t|kgs?|cbm|units?|nos\.?|pcs|pieces|cartons?|pallets?|bags?|containers?|kl|litres?|liters?)?\s+(?:of\s+)?/i, "");
  t = (/\p{L}{3}/u.test(bare) ? bare : t).replace(/[\s,.:;-]+$/, "");
  if (t.length > 60) t = t.slice(0, 61).replace(/\s+\S*$/, "").replace(/[\s,.:;-]+$/, "");
  return t && t[0].toUpperCase() + t.slice(1);
}

/** One meaning of "late" for the whole app: expected at least an hour after the plan, or already more than an hour past the expected arrival. */
export const isLate = (g: { late_hours: number; eta: string | Date | null }) => g.late_hours >= 1 || (!!g.eta && Date.now() - +new Date(g.eta) > 36e5);
