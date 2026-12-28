import { enq, not, P, T, type Sample } from "./kit";
import type { Pair } from "./pairs";
/** Written after all tuning, in deliberately awkward styles, to see how the rules do on text they were not shaped by. 
    First score, before the rules saw any of it: kind 73%, cargo 45%, quantity 90%, unit 90%, start 100%, destination 100%, ready date 95%.
    This is the fairest guess of how the rules do on odd messages. The rules were improved afterwards, so today's higher score is no longer a fair test. */
export const FRESH: Sample[] = [
  enq(`Morning! Got a client with 2x20 + 3x40HC out of Mundra for Houston. Homeware. When can you load? They're good to go from the 8th.`, T.FCL, 2, "container", P.MUN, P.HOU, "2027-01-08", { also: ["3x40hc"] }),
  enq(`Trf of 1 no. 45T reach stacker from Chennai to Vizag, low bed reqd. Wt 72 T. Dt: 7-Jan`, T.MAC, 1, "unit", P.CHE, P.VIZ, "2027-01-07"),
  enq(`We hv 14,500 kgs of cardamom & pepper (spices) at Kochi, buyer in Hamburg. Pls work out air as well as sea. Goods avlbl 11 Jan`, T.GRN, 14500, "kg", P.KOC, P.HAM, "2027-01-11"),
  enq(`Sir, 9 tarikh ko 32 MT maida Indore se nikalna hai, Dhaka deliver karna hai via Petrapole. Bhada kitna?`, T.GRN, 32, "tonne", P.IND, P.DHA, "2027-01-09"),
  enq(`Greetings.\nOur principals wish to charter space for 6,500 mts wheat in bulk.\nL/port: Kandla\nD/port: Djibouti\nLaycan: 12/18 Feb 2027\nPls indicate best.\nBrgds\nDemo Chartering`, T.GRN, 6500, "tonne", P.KAN, P.DJI, "2027-02-12"),
  enq(`Client: undisclosed. Item: MS angles and channels 85T. Raipur - Pune. Trailer 40 ft. Material lifting from 5th onwards.`, T.STL, 85, "tonne", P.RAI, P.PUN, "2027-01-05"),
  enq(`could u check what it'd cost to get 3 pallets (540kg total) of vitamin capsules to Frankfurt out of Mumbai airport, needs 15-25 deg`, T.MED, 540, "kg", P.MUMA, P.FRA, null),
  enq(`Please refer trailing mail and share ex-works Faridabad to Durban port rate for 26 MT forgings. Cargo can be collected on 13-01-2027.\n\nThanks\nDemo\n\nOn Sun, Dec 27, 2026 at 8:00 PM Demo <demo@x.example.com> wrote:\n> Earlier enquiry was 40 MT castings Pune to Lagos, ready 2 Jan`, T.STL, 26, "tonne", P.DEL, P.DUR, "2027-01-13"),
  enq(`1 x 20 reefer, ice cream, Mundra to Salalah, set temp -22, vessel cut off 10 Jan, cargo ready 8 Jan`, T.CLD, 1, "container", P.MUN, P.SAL, "2027-01-08"),
  enq(`Need two low-bed trailers to carry a 58 ton transformer from Jaipur to Mundra, 20th Jan`, T.MAC, 1, "unit", P.JAI, P.MUN, "2027-01-20"),
  enq(`Kindly offer for transporting 24000 L of HSD weekly between Paradip & Raipur starting 1st of Feb.`, T.FUEL, 24000, "litre", P.PAR, P.RAI, "2027-02-01"),
  enq(`Our factory at Ludhiana makes bicycles. 1800 CTN for Lagos, 3 x 40' HC, CBM 201, ex factory date 29.01.27`, T.FCL, 3, "container", P.LUD, P.LAG, "2027-01-29"),
  enq(`HOUSEHOLD GOODS OF MR DEMO, FROM SINGAPORE TO BANGALORE, 22 CBM, COLLECTION 6TH JANUARY, DOOR TO DOOR`, T.HOU, 22, "cubic metre", P.SIN, P.BLR, "2027-01-06"),
  enq(`hi need 5 cars moved delhi to guwahati on car carrier next week`, T.VEH, 5, "unit", P.DEL, P.GUW, null),
  enq(`Freight for 40 drums of hydraulic oil, 8 MT nett, Mumbai to Kampala. Not hazardous. Date open.`, null, 8, "tonne", P.MUM, P.KAM, null),
  enq(`We'd like to ship gypsum boards 11 loads x 28 MT from Jebel Ali to Kochi, first load on 15 Jan`, T.CEM, 28, "tonne", P.JEB, P.KOC, "2027-01-15"),
  enq(`Kapas ki 200 ganth Ahmedabad se Chattogram, total 34 ton, 14 jan`, T.TEX, 34, "tonne", P.AHM, P.CTG, "2027-01-14"),
  enq(`Copper concentrate 1100 dmt, big bags, from Durban into Kandla. ETA wanted by 20 Feb, loading readiness 22 Jan.`, T.ORE, 1100, "tonne", P.DUR, P.KAN, "2027-01-22", { by: "2027-02-20" }),
  enq(`Aapke paas Nagpur se Vizag ke liye return load ki gaadi hai? 21 ton santra hai, parso subah`, T.GRN, 21, "tonne", P.NAG, P.VIZ, "2026-12-30"),
  enq(`Expo booth 14 crates, 3.2T, 19m3 to New York by air from Delhi. On-site by 25 Jan. Pick 10 Jan.`, T.ANY, 3.2, "tonne", P.DEL, P.NYC, "2027-01-10", { by: "2027-01-25" }),
  not("partner_update", `LR 5521 vehicle abhi Guwahati se 80 km pehle hai, raat tak aa jayega`),
  not("partner_update", `Shipping line has rolled our containers to next vessel, new ETD 6 Jan`),
  not("partner_update", `Seal intact, cargo handed to consignee at 4:15pm, signed copy to follow`),
  not("partner_update", `Rain at Chennai port, crane work stopped since 2 pm`),
  not("vendor_reply", `Fine by us at 41. Raise the booking.`),
  not("vendor_reply", `We've decided not to move ahead for now. Will come back to you if anything changes.`),
  not("vendor_reply", `Bit steep. Any room on the Mombasa price?`),
  not("other", `What documents do you need from us to open a credit account?`),
  not("other", `Hi, wrong number, sorry`),
  not("other", `Your invoice for load LD-1044 shows 18% tax, please correct and send again.`, { q: null }),
];
const s = (a: string, b: string, why: string): Pair => ({ a, b, truth: "same", why }), d = (a: string, b: string, why: string): Pair => ({ a, b, truth: "different", why });
/** First score: no wrong "same" in 8 look-alikes, no wrong "different", 9 of 12 left to a person. */
export const FRESH_PAIRS: Pair[] = [
  d("Wooden furniture 6 x 40ft Mundra to Hamburg ready 12 January", "Metal furniture 6 x 40ft Mundra to Hamburg ready 12 January", "other furniture"),
  d("Electric motors 14 MT Pune to Rotterdam ready 10 January", "Electric cables 14 MT Pune to Rotterdam ready 10 January", "goods not in any list"),
  d("Raw sugar 5000 MT Kandla to Jeddah ready 20 January", "Icing sugar 5000 MT Kandla to Jeddah ready 20 January", "other sugar"),
  d("Used laptops 300 cartons Singapore to Mumbai ready 5 January", "New laptops 300 cartons Singapore to Mumbai ready 5 January", "used and new"),
  d("Tyre cord fabric 24 MT Chennai to Durban ready 8 January", "Tyres 24 MT Chennai to Durban ready 8 January", "cord is not tyres"),
  d("Machinery parts 9 MT Pune to Mombasa ready 14 January", "Machinery 9 MT Pune to Mombasa ready 14 January", "parts are not machines"),
  d("Sulphuric acid 98% 60 MT Mundra to Mombasa ready 9 January", "Acid slurry 60 MT Mundra to Mombasa ready 9 January", "other acid"),
  d("Tractors 30 units with loaders Ludhiana to Tema ready 21 January", "Tractor trolleys 30 units Ludhiana to Tema ready 21 January", "trolleys are not tractors"),
  s("Auto spare parts 35 MT on pallets Pune to Mombasa ready 12 January", "35 tons automobile spares palletised, Chakan to Mombasa, ready 12 Jan", "reworded"),
  s("Ceramic tiles 300 MT Ahmedabad to Jebel Ali ready 8 January", "300 ton tiles ahmedabad jebel ali 9 jan", "short"),
  s("Potassium nitrate 40 MT UN1486 Mundra to Santos ready 19 January", "UN 1486 potassium nitrate, 20 tonnes, Mundra to Santos, ready 19th Jan", "half, UN shared"),
  s("Wheat flour 125 MT Kandla to Djibouti ready 5 February", "125 MT wheat flour (maida) in 50 kg bags, Kandla to Djibouti, 6 Feb", "one adds the packing"),
];
