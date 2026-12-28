import type { Pair } from "./pairs";
const s = (a: string, b: string, why: string): Pair => ({ a, b, truth: "same", why }), d = (a: string, b: string, why: string): Pair => ({ a, b, truth: "different", why }), q = (a: string, b: string, why: string): Pair => ({ a, b, truth: "unsure", why });
/** Written after the first round of tuning and scored once before any change was made for it.
    That first score: 5 wrong "same" in 11 look-alikes, such as wheat and wheat flour. The rule about words beside the goods was added because of it. */
export const PAIRS_2: Pair[] = [
  s("60 nos Eicher trucks 14 ton, Indore to Dar es Salaam, RORO, ready 1 Feb", "Eicher 14 ton trucks 60 units from Pithampur to Dar, ready 31 January, drive on ship", "make and count shared"),
  s("Diesel generator 1010 KVA, 1 unit 11.5 MT, Chennai to Dhaka, ready 15 January", "genset 1010 kva single unit chennai to dhaka by road 11.5 ton, ready 17 jan", "rating shared"),
  s("Wheat 600 MT Kandla to Dar es Salaam, ready 25 January", "600 tons wheat in bulk, Gandhidham to Dar es Salaam, ready 25th Jan", "same place, other name"),
  s("Ceramic tiles 7 x 40ft, 189 MT, Mundra to Antwerp, ready 18 January", "Tiles 189 tonnes Ahmedabad to Antwerp ready 16 Jan, 7 containers", "asked from the factory"),
  s("Farm tractors 45 hp 45 units Pune to Dar es Salaam ready 11 January", "tractors 45 HP, qty 9, pune to dar, ready 12 january", "split of 45 in five"),
  s("Paint UN1263 class 3, 12.4 MT, 16 pallets, Pune to Jebel Ali, ready 11 January", "16 pallets paints, UN 1263, 12.4 tonnes, JNPT to Dubai, ready 12 January", "asked from the port, UN shared"),
  s("Onions 28 MT Mumbai to Colombo, ready 3 January", "pyaaz 28 ton nhava sheva se colombo, 3 jan", "Hindi"),
  d("Farm tractors 45 hp 45 units Pune to Dar es Salaam ready 11 January", "Farm tractors 75 hp 45 units Pune to Dar es Salaam ready 11 January", "other power"),
  d("Wheat 600 MT Kandla to Dar es Salaam, ready 25 January", "Wheat flour 600 MT Kandla to Dar es Salaam, ready 25 January", "flour is not wheat"),
  d("Steam coal 5000 MT Paradip to Chennai ready 10 February", "Bauxite 5000 MT Paradip to Chennai ready 10 February", "other mineral"),
  d("Mobile phones 300 cartons Shanghai to Delhi Airport ready 3 January", "Mobile phone covers 300 cartons Shanghai to Delhi Airport ready 3 January", "covers are not phones"),
  d("Steel scrap HMS 500 MT Jebel Ali to Mundra ready 2 February", "Aluminium scrap 500 MT Jebel Ali to Mundra ready 2 February", "other scrap"),
  d("Hydraulic excavator 21 ton, 2 units, Indore to Durban, ready 14 January", "Backhoe loader 8 ton, 2 units, Indore to Durban, ready 14 January", "other machine"),
  d("Cotton shirts 900 cartons Coimbatore to Rotterdam ready 9 January", "Cotton socks 900 cartons Coimbatore to Rotterdam ready 9 January", "socks are not shirts"),
  d("Basmati rice 1200 MT in 25 kg bags Kandla to Jeddah ready 20 January", "Basmati rice 1200 MT in 25 kg bags Kandla to Dammam ready 20 January", "other destination"),
  d("Used cars 30 units Mumbai to Mombasa ready 10 January", "New ambulances 30 units Mumbai to Mombasa ready 10 January", "other vehicle"),
  d("Ductile iron pipes 6 inch 90 MT Kolkata to Chattogram ready 20 January", "PVC pipes 90 MT Kolkata to Chattogram ready 20 January", "plastic pipes are not iron"),
  d("Generator spare parts 9 MT Singapore to Mombasa ready 20 January", "Generator 1 unit 9 MT Singapore to Mombasa ready 20 January", "parts are not the machine"),
  q("Palm oil 200 KL Port Klang to Kolkata ready 9 January", "palm oil 88 KL Port Klang to Kolkata ready 13 January", "common cargo"),
  q("Garments 9 tonnes Delhi to Kathmandu", "readymade garments 12 tonnes Delhi to Kathmandu ready 5 January", "common cargo, no date"),
  q("Granite slabs 130 MT Chennai to Antwerp ready 10 January", "granite 52 MT Chennai to Antwerp ready 19 January", "common cargo"),
  q("Rice 300 MT Kandla to Mombasa ready 7 January", "Basmati rice 100 MT Kandla to Mombasa ready 7 January", "the kind of rice is not said"),
];
/** Written after the second round, aimed at the worst mistake: two loads that share most words but are not one. 
    First score, with that rule in place: no wrong "same" in 12 look-alikes, 1 wrong "different", 9 left to a person. */
export const PAIRS_3: Pair[] = [
  d("Truck tyres 24 MT Ahmedabad to Jebel Ali ready 8 January", "Bicycle tyres 24 MT Ahmedabad to Jebel Ali ready 8 January", "other tyres"),
  d("Steel pipes 90 MT Kolkata to Chattogram ready 20 January", "Steel pipe fittings 90 MT Kolkata to Chattogram ready 20 January", "fittings are not pipes"),
  d("Cotton yarn 40 MT Coimbatore to Rotterdam ready 19 January", "Polyester yarn 40 MT Coimbatore to Rotterdam ready 19 January", "other yarn"),
  d("Frozen shrimp 26 MT Kochi to Felixstowe ready 4 January", "Dried shrimp 26 MT Kochi to Felixstowe ready 4 January", "dried is not frozen"),
  d("Red onions 28 MT Mumbai to Colombo ready 3 January", "Onion powder 28 MT Mumbai to Colombo ready 3 January", "powder is not onions"),
  d("White cement 300 MT Ahmedabad to Jebel Ali ready 8 January", "Grey cement 300 MT Ahmedabad to Jebel Ali ready 8 January", "other cement"),
  d("Hydrochloric acid 60 MT Ahmedabad to Jebel Ali ready 9 January", "Phosphoric acid 60 MT Ahmedabad to Jebel Ali ready 9 January", "other acid"),
  d("City buses 35 units Pune to Mombasa ready 15 January", "Bus bodies 35 units Pune to Mombasa ready 15 January", "bodies are not buses"),
  d("Leather shoes 12 MT Delhi to New York ready 9 January", "Leather bags 12 MT Delhi to New York ready 9 January", "goods not in any list"),
  d("Copper wire 38 MT Pune to Dammam ready 14 January", "Copper scrap 38 MT Pune to Dammam ready 14 January", "scrap is not wire"),
  d("Solar panels 1000 cartons Shanghai to Mundra ready 10 February", "Solar inverters 1000 cartons Shanghai to Mundra ready 10 February", "inverters are not panels"),
  d("Marble slabs 130 MT Chennai to Antwerp ready 10 January", "Granite slabs 130 MT Chennai to Antwerp ready 10 January", "other stone"),
  s("Leather shoes 12 MT Delhi to New York ready 9 January", "12 tons leather shoes new delhi to new york, ready 10 jan", "same words"),
  s("Marble slabs 130 MT Chennai to Antwerp ready 10 January", "marble slab 130 tons chennai - antwerp rdy 11 jan", "same words"),
  s("Cotton yarn 40 MT Coimbatore to Rotterdam ready 19 January", "yarn (cotton) 40 tonnes from Kochi port to Rotterdam ready 20 January", "asked from the port"),
  s("City buses 35 units Pune to Mombasa ready 15 January", "35 nos bus pune to mombasa ready 15 jan ro ro", "short words"),
  s("Hydrochloric acid 60 MT UN1789 Ahmedabad to Jebel Ali ready 9 January", "HCl acid UN 1789, 30 MT, Mundra to Jebel Ali, ready 9 January", "UN shared, half"),
  s("Red onions 28 MT Mumbai to Colombo ready 3 January", "28 MT onions, JNPT to Colombo, loading 4 Jan", "one leaves out the colour"),
];
