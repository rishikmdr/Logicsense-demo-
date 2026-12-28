/** Two enquiries each. truth: would an experienced freight person say it is one load? "unsure" means the texts alone cannot settle it. */
export interface Pair { a: string; b: string; truth: "same" | "different" | "unsure"; why: string; sameVendor?: boolean }
const s = (a: string, b: string, why: string): Pair => ({ a, b, truth: "same", why }), d = (a: string, b: string, why: string): Pair => ({ a, b, truth: "different", why }), q = (a: string, b: string, why: string): Pair => ({ a, b, truth: "unsure", why });
const TIP = "Please quote for 100 units tipper trucks 6x4 from Pune to Mombasa. Ready 15 January. Vehicles are in running condition.";
const TRA = "45 units farm tractors 45 hp, from Pune to Dar es Salaam, ready 11 Jan, can be driven on board";
const TX = "Power transformer 125 MVA, 1 unit, 96 MT, 8.2 x 3.6 x 4.1 m, Bengaluru to Singapore, ready 31 Jan";
const COIL = "Hot rolled steel coils 450 MT, grade E250, max piece 22 MT, Kolkata to Chattogram, ready 10 January";
const RICE = "1200 MT basmati rice 1121 in 25 kg bags, Kandla to Jeddah, ready 20 January";
const SHR = "Frozen shrimp 26 MT, -18 C, Kochi to Felixstowe, ready 4 Jan";
const RES = "Resin UN1866 class 3, 60 MT in drums, Ahmedabad to Jebel Ali, ready 9 Jan";
const SHIRT = "900 cartons cotton shirts, 11 tonnes, 63 cbm, Coimbatore to Rotterdam, ready 9 January";
export const PAIRS: Pair[] = [
  /* Same load, other words */
  s(TIP, "Hi, need rate for 100 nos 6 wheel dumpers ex Chakan Pune to Mombasa port. Vehicles ready around 16 January. Roll-on ship preferred.", "dumpers are tippers"),
  s(TIP, "bhai 100 tipper 6x4 pune to mombasa, ready 15 jan, rate batao", "short WhatsApp"),
  s(TIP, "Requirement: movement of one hundred 6x4 tippers, new, Pune to Kenya (Mombasa). CRD 14/01/2027", "reworded"),
  s(TRA, "Freight needed for 45 tractors of 45 hp ex Pune, destination Dar. Available 11 January. Driveable.", "reworded"),
  s(TX, "Need price to move one transformer 125 MVA, about 96 tons, Bangalore to Singapore port, dims 8.2 x 3.6 x 4.1 mtr. End of January.", "odd size shared"),
  s(COIL, "HR coils grade E250, 450 tonnes, heaviest coil 22 t. Haldia to Chittagong. Cargo ready 10-01-2027", "grade shared"),
  s(RICE, "Freight wanted: basmati 1121, 1,200 tons packed in 25 kg bags. Load Kandla, discharge Jeddah. Readiness 21 Jan", "grade shared"),
  s(SHR, "26 tons shrimps frozen minus 18, Cochin to Felixstowe, 4th january reefer", "reworded"),
  s(RES, "Need rate 60 tonnes UN 1866 resin solution, class 3, drums, ex Ahmedabad to Dubai (Jebel Ali), ready 10 January", "UN shared"),
  s(SHIRT, "Garments 900 ctns, 63 cbm, 11 tons. Tiruppur to Rotterdam. Goods ready 9 Jan", "counts and volume shared"),
  /* Same load, other quantities, and splits */
  s(TIP, "Need price for 50 tipper trucks 6x4, Pune to Mombasa, running condition, ready 15 January", "one vendor was told half"),
  s(TIP, "20 tippers 6x4 Pune to Mombasa, ready 15 January, driven on board", "split 100 as 20 five times"),
  s(TIP, "Please quote 20 units tipper trucks 6x4, Pune to Mombasa. Ready 16 January. Running condition.", "split, second vendor"),
  s(TIP, "we want to send 20 nos of 6x4 tipper, pune - mombasa port, ro-ro, 15/01", "split, third vendor"),
  s(TIP, "Enquiry for 20 new 6x4 tippers from Chakan to Mombasa, available 14 Jan", "split, fourth vendor"),
  s(TIP, "tipper truck 6x4 qty 20 units pune mombasa ready 15 jan rate", "split, fifth vendor"),
  s(COIL, "HR coils E250, 200 MT, Haldia to Chittagong, ready 12 January, max coil 22 MT", "part quantity, grade shared"),
  s(RICE, "600 MT basmati rice 1121, 25 kg bags, Kandla to Jeddah, ready 20 January", "half quantity, grade shared"),
  s(SHIRT, "450 cartons cotton shirts Coimbatore to Rotterdam, 31.5 cbm, ready 9 January", "half quantity"),
  s("Solar panels 545 W mono PERC, 2,400 cartons, Shanghai to Mundra, ready 25 January", "545W mono perc panels 1200 cartons shanghai mundra ready 25 jan", "half quantity, model shared"),
  /* Nearest port or unit differs */
  s(TIP, "100 tipper trucks 6x4, Nhava Sheva to Mombasa, ready 17 January, running condition", "asked from the port instead of the factory"),
  s(TX, "Transformer 125 MVA 96 MT, Chennai to Singapore, 8.2 x 3.6 x 4.1 m, ready 2 Feb", "asked from the port"),
  s(COIL, "HR coils E250 450 MT, Jamshedpur to Chittagong, ready 10 January, max 22 MT per coil", "asked from the plant"),
  s(SHIRT, "900 cartons cotton shirts from Kochi to Rotterdam, 63 cbm 11 tonnes, ready 11 January", "asked from the port"),
  s(RICE, "12,000 quintals basmati rice 1121 in 25 kg bags, Kandla to Jeddah, ready 20 January", "quintals are tonnes"),
  s("Insulin injections, 1850 kg, 2 to 8 C, Hyderabad to Frankfurt, ready 4 January", "1.85 MT insulin 2-8 C by air, Hyderabad to Frankfurt, ready 4 jan", "tonnes and kg"),
  s("Refined soya oil 44 KL in flexitanks, Kandla to Mombasa, ready 11 January", "44,000 litres refined soya oil, flexitank, Kandla to Mombasa, ready 11 January", "litres and kilolitres"),
  s("HSD diesel 120 KL Mundra to Jaipur, UN1202, ready 31 December", "Diesel tanker rate, 1,20,000 litres, UN 1202, Mundra to Jaipur, loading 31 Dec", "Indian number style"),
  /* Same vendor asks again, dates move */
  { ...s(SHR, "Reminder: please send rate for frozen shrimp 26 MT, -18 C, Kochi to Felixstowe, ready 4 Jan", "same vendor reminder"), sameVendor: true },
  { ...s(TRA, "Any update on the 45 tractors 45 hp Pune to Dar es Salaam? Ready date is now 18 January, drive on board", "same vendor, date moved a week"), sameVendor: true },
  s(TIP, "100 tipper trucks 6x4 Pune to Mombasa, now ready 25 January, running condition", "same count and model, date moved ten days"),
  s(TX, "Transformer 125 MVA, 96 MT, Bengaluru to Singapore. Dispatch moved to 15 February. 8.2 x 3.6 x 4.1 m", "one of a kind, date moved"),
  /* Look-alikes that are separate */
  d(TIP, "100 tipper trucks 6x4 from Pune to Durban, ready 15 January", "other destination"),
  d(TIP, "35 buses 24 seater, Pune to Mombasa, ready 15 January", "buses are not tippers"),
  d(TIP, "60 farm tractors 45 hp Pune to Mombasa, ready 20 January", "tractors are not tippers"),
  d(TIP, "Used 10 wheeler tractor heads 4x2, 12 units, Pune to Mombasa, ready 2 March", "other vehicle, other date"),
  d(COIL, "TMT bars 12 mm Fe500, 250 MT, Kolkata to Chattogram, ready 9 January", "bars are not coils"),
  d(COIL, "Galvanised steel pipes 6 inch, 90 MT, Kolkata to Chattogram, ready 20 January", "pipes are not coils"),
  d(COIL, "Hot rolled coils grade E350, 450 MT, max piece 18 MT, Kolkata to Chattogram, ready 10 April", "other grade, other season"),
  d(RICE, "White sugar 800 MT in 50 kg bags, Kandla to Jeddah, ready 20 January", "sugar is not rice"),
  d(RICE, "Non basmati parboiled rice 5 percent broken, 3000 MT, 50 kg bags, Kandla to Jeddah, ready 28 March", "other rice, other date"),
  d(RICE, "Yellow maize 1200 MT Kandla to Jeddah, ready 20 January", "maize is not rice"),
  d(SHR, "Frozen boneless meat 26 MT, -18 C, Kochi to Felixstowe, ready 4 Jan", "meat is not shrimp"),
  d(SHR, "Fresh grapes 26 MT, 1 C, Kochi to Felixstowe, ready 4 Jan", "grapes are not shrimp"),
  d(RES, "Caustic soda flakes UN1823 class 8, 60 MT, Ahmedabad to Jebel Ali, ready 9 Jan", "other UN number"),
  d(RES, "Paint UN1263 class 3, 60 MT in drums, Ahmedabad to Jebel Ali, ready 9 Jan", "other UN number, same class"),
  d(SHIRT, "300 cartons bed linen, 24 cbm, Coimbatore to Rotterdam, ready 9 January", "linen is not shirts"),
  d(SHIRT, "Cotton yarn 40 MT Coimbatore to Rotterdam, ready 19 January", "yarn is not shirts"),
  d(TX, "Transformer 25 MVA, 2 units, 38 MT each, 5.1 x 2.9 x 3.3 m, Bengaluru to Singapore, ready 31 Jan", "other rating and size"),
  d(TX, "Textile machinery 14 cases, Bengaluru to Singapore, ready 31 Jan", "other machine"),
  d("Mobile phone parts 120 cartons, Singapore to Mumbai, ready 3 January", "Network equipment 120 cartons, Singapore to Mumbai, ready 3 January", "other goods"),
  d("Auto spare parts on pallets 24 MT, Ahmedabad to Jebel Ali, ready 8 Jan", "Tyres 24 MT, Ahmedabad to Jebel Ali, ready 8 Jan", "tyres are not spare parts"),
  d("Auto spare parts on pallets 24 MT, Ahmedabad to Jebel Ali, ready 8 Jan", "Plastic goods in cartons 24 MT, Ahmedabad to Jebel Ali, ready 8 Jan", "other goods"),
  d("Portland cement 300 MT bags, Ahmedabad to Jebel Ali, ready 8 January", "Ceramic tiles 300 MT on pallets, Ahmedabad to Jebel Ali, ready 8 January", "tiles are not cement"),
  d("Diesel 120 KL Mundra to Jaipur, UN1202, ready 31 Dec", "Petrol 120 KL Mundra to Jaipur, UN1203, ready 31 Dec", "petrol is not diesel"),
  d("Iron ore fines 3800 MT Raipur to Visakhapatnam, ready 5 January", "Steam coal 3800 MT Raipur to Visakhapatnam, ready 5 January", "coal is not ore"),
  d("300 goats Hyderabad to Dubai Airport, ready 7 January", "40 cattle Hyderabad to Dubai Airport, ready 7 January", "other animals"),
  d("Household goods 38 cbm Delhi to Nairobi, moving 20 January", "Household goods 12 cbm Delhi to Nairobi, moving 25 March", "two families"),
  d("6 x 40ft HC containers furniture Mundra to Hamburg, ready 12 January", "6 x 20ft containers tiles Mundra to Hamburg, ready 12 January", "other goods and size"),
  d(SHR, "Frozen shrimp 26 MT, -18 C, Kochi to Rotterdam, ready 4 Jan", "other destination"),
  /* Common cargo on a busy route: the texts cannot settle it */
  q("TMT bars 250 MT Jamshedpur to Chattogram, ready 9 January", "TMT bars 400 MT Jamshedpur to Chattogram, ready 14 January", "common steel, no grade"),
  q("Portland cement in bags 500 MT Raipur to Colombo, ready 9 January", "cement 180 MT Raipur to Colombo ready 13 jan", "common cargo"),
  q("White sugar 300 MT Kandla to Mombasa, ready 7 January", "sugar 140 MT Kandla to Mombasa, ready 12 January", "common cargo"),
  q("Full containers 5 x 40 ft Mundra to Jebel Ali, general goods, ready 7 January", "3 x 40 ft Mundra to Jebel Ali, ready 10 January", "containers say nothing of the goods"),
  q(TIP, "Trucks from Pune to Mombasa, how much?", "almost nothing said"),
  q("Farm tractors 45 units Pune to Dar es Salaam ready 11 Jan", "tractors 10 units Pune to Dar es Salaam ready 28 January", "common cargo, dates apart"),
];
export const PAIRS_HELD_OUT: Pair[] = [
  s("Hydraulic press 400 ton capacity, 42 MT, 6.1 x 3.2 x 3.8 m, Indore to Durban, ready 20 Jan", "Press machine 42 tonnes, size 6.1x3.2x3.8 mtr, from Indore to Durban, ready 22 January", "same size and weight"),
  s("80 light trucks 7 t Pune to Dar es Salaam, ready 12 January", "80 nos light truck 7 ton, JNPT to Dar, 14 January", "asked from the port"),
  s("Caustic soda flakes 80 MT UN1823 class 8 Ahmedabad to Hamburg ready 5 January", "caustic flakes 40 tons UN1823, Ahmedabad to Hamburg, ready 5 jan", "half quantity, UN shared"),
  s("Mini buses 24 seats, 18 units, Indore to Durban, ready 9 January", "Eighteen 24 seater mini buses from Indore to Durban. Ready 9 Jan.", "number in words"),
  s("Manganese ore 46 percent grade, 2500 MT, Raipur to Colombo, ready 15 January", "2,500 tonnes manganese ore Mn 46, Vizag to Colombo, 18 January", "asked from the port, grade shared"),
  s("Frozen boneless meat 28 MT -18 C Mumbai to Jeddah ready 6 January", "28 tons boneless buffalo meat frozen, reefer, JNPT to Jeddah, ready 6 Jan", "reworded"),
  d("Mini buses 24 seats, 18 units, Indore to Durban, ready 9 January", "18 excavators Indore to Durban ready 9 January", "other machines"),
  d("Palm oil 200 KL Kandla to Mombasa ready 9 January", "Refined sunflower oil 200 KL Kandla to Mombasa ready 9 January", "other oil"),
  d("Wheat 900 MT Kandla to Dar es Salaam, ready 10 January", "Rice 900 MT Kandla to Dar es Salaam, ready 10 January", "rice is not wheat"),
  d("Tablets in cartons 900 kg 15 to 25 C Delhi Airport to Dubai Airport ready 4 January", "Vaccines 900 kg 2 to 8 C Delhi Airport to Dubai Airport ready 4 January", "other temperature and goods"),
  d("Aluminium ingots 75 MT Nagpur to Shanghai ready 30 December", "Copper cathodes 75 MT Nagpur to Shanghai ready 30 December", "other metal"),
  d("LED televisions 300 cartons Shanghai to Mumbai ready 5 January", "Laptops 300 cartons Shanghai to Mumbai ready 5 January", "other goods"),
  q("Handicrafts in cartons 12 MT Delhi to New York ready 9 January", "handicraft goods 7 MT delhi to new york 16 january", "common cargo"),
  q("Coal 3800 MT Visakhapatnam to Raipur ready 5 January", "steam coal 2000 tonnes vizag to raipur ready 12 january", "common cargo"),
  d("Fertiliser urea 540 MT Mundra to Port Said, ready 10 February", "Fertiliser DAP 540 MT Mundra to Port Said, ready 10 February", "other fertiliser"),
];
