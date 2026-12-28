import type { Pair } from "./pairs";
const s = (a: string, b: string, why: string): Pair => ({ a, b, truth: "same", why }), d = (a: string, b: string, why: string): Pair => ({ a, b, truth: "different", why }), q = (a: string, b: string, why: string): Pair => ({ a, b, truth: "unsure", why });
/** Written after the rules about materials, states and made-from goods, to see whether the bolder judge now goes wrong.
    First score, before any change was made for it: 15 of 24 as expected, 1 wrong "same" (dried fish taken for fresh fish, a gap older than the new rules), no wrong "different", 8 left to a person.
    Words such as fresh, frozen and dried, and pairs such as lorry and truck, were handled because of it. */
export const PAIRS_4: Pair[] = [
  s("Cotton yarn 40 MT Coimbatore to Antwerp ready 19 January", "yarn 40 tons Coimbatore to Antwerp, ready 20 Jan", "one side leaves out the material"),
  s("MS pipes 60 MT Kolkata to Dhaka ready 8 January", "steel pipes 60 tonnes Kolkata to Dhaka ready 9 January", "two names for one material"),
  s("White sugar 2000 MT Kandla to Mombasa ready 14 January", "refined sugar 2000 tons Kandla to Mombasa, ready 15 Jan", "two names for one grade"),
  s("Truck tyres 24 MT Chennai to Durban ready 8 January", "lorry tyres 24 ton Chennai to Durban, ready 8 Jan", "two names for one use"),
  s("Teak wood furniture 4 x 40ft Mundra to Hamburg ready 12 January", "wooden furniture 4 x 40 ft Mundra to Hamburg ready 13 Jan", "two names for one material"),
  s("Leather shoes 8 MT Chennai to London ready 11 January", "8 tons leather footwear Chennai to London, ready 11 Jan", "shoes said two ways"),
  s("Automobile spare parts 22 MT Pune to Jebel Ali ready 6 January", "auto spares 22 tons Chakan to Jebel Ali, ready 7 Jan", "parts said two ways"),
  s("Frozen buffalo meat 27 MT Mumbai to Jeddah ready 9 January", "buff meat frozen 27 tons reefer Mumbai to Jeddah, 9 Jan ready", "meat, not animals"),
  s("Mobile phones with chargers 200 cartons Shanghai to Delhi Airport ready 3 January", "200 ctns mobile phones Shanghai to Delhi airport ready 3 Jan", "a part packed with the goods"),
  s("Wheat 900 MT Kandla to Jeddah ready 20 January", "gehun 900 ton kandla se jeddah, 20 jan ready", "Hindi"),
  s("Brass fittings and pipes 12 MT Mundra to Hamburg ready 9 January", "pipes 12 MT Mundra to Hamburg ready 9 January", "one side leaves out an item"),
  d("Live buffalo 40 head Kolkata to Dhaka ready 8 January", "Frozen buffalo meat 40 MT Kolkata to Dhaka ready 8 January", "animals are not meat"),
  d("Jute yarn 30 MT Kolkata to Antwerp ready 8 January", "Cotton yarn 30 MT Kolkata to Antwerp ready 8 January", "other yarn"),
  d("Copper pipes 14 MT Mumbai to Dammam ready 15 January", "Plastic pipes 14 MT Mumbai to Dammam ready 15 January", "other pipes"),
  d("Rice 400 MT Kandla to Mombasa ready 11 January", "Rice bran 400 MT Kandla to Mombasa ready 11 January", "bran is not rice"),
  d("Fresh fish 18 MT Kochi to Dubai ready 5 January", "Dried fish 18 MT Kochi to Dubai ready 5 January", "other state"),
  d("Sulphuric acid 50 MT Mundra to Mombasa ready 9 January", "Nitric acid 50 MT Mundra to Mombasa ready 9 January", "other acid"),
  d("Car tyres 20 MT Chennai to Durban ready 10 January", "Tractor tyres 20 MT Chennai to Durban ready 10 January", "other tyres"),
  d("Laptops 200 cartons Singapore to Mumbai ready 5 January", "Laptop chargers 200 cartons Singapore to Mumbai ready 5 January", "chargers are not laptops"),
  d("Plastic furniture 5 x 40ft Mundra to Hamburg ready 12 January", "Wooden furniture 5 x 40ft Mundra to Hamburg ready 12 January", "other furniture"),
  d("Leather belts 6 MT Delhi to London ready 9 January", "Leather wallets 6 MT Delhi to London ready 9 January", "goods not in any list"),
  d("Glass bottles 18 MT Ahmedabad to Mombasa ready 9 January", "Glass jars 18 MT Ahmedabad to Mombasa ready 9 January", "one word apart"),
  q("Pipes 44 MT Kolkata to Dhaka ready 9 January", "steel pipes 80 MT Kolkata to Dhaka ready 15 January", "common cargo, other quantity"),
  q("Furniture 4 x 40ft Mundra to Hamburg", "wooden furniture 6 x 40ft Mundra to Hamburg ready 13 January", "no date"),
];
