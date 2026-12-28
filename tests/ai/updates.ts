import { P } from "./kit";
export interface UpdateSample { text: string; type: string; place?: string | null; eta?: string | null; temp?: number | null; problem?: boolean }
const u = (text: string, type: string, place: string | null = null, eta: string | null = null, temp: number | null = null): UpdateSample => ({ text, type, place, eta, temp });
export const UPDATES: UpdateSample[] = [
  u("Reached Nhava Sheva 6.30 am", "arrived", P.MUM), u("Truck stuck at Raxaul border, long queue", "border_wait", P.RAX), u("Tyre puncture near Nagpur, 5 hours delay", "breakdown", P.NAG),
  u("Vessel berthed at Mombasa last night", "arrived", P.MOM), u("Ship waiting at outer anchorage Mombasa, berth expected 3 Jan", "port_wait", P.MOM, "2027-01-03"), u("Reefer reading -18 C all ok", "condition", null, null, -18),
  u("temp showing -11 deg, unit alarm on", "condition", null, null, -11), u("Loaded 24 MT and left Kandla at 11 pm", "departed", P.KAN), u("Loading done at Pune, waiting for papers", "picked_up", P.PUN),
  u("Vehicle EX 05 CD 4521 crossed Indore toll, will reach Mumbai on 30 Dec", "position", P.IND, "2026-12-30"), u("Customs hold at Jebel Ali, certificate of origin missing", "customs_hold", P.JEB), u("Out of charge received at Mundra", "customs_cleared", P.MUN),
  u("Customs cleared Dar es Salaam this morning", "customs_cleared", P.DAR), u("Delivered at Jaipur, POD signed", "delivered", P.JAI), u("Unloading complete at Nairobi warehouse", "delivered", P.NAI),
  u("2 cartons found wet at unloading in Hamburg", "damage", P.HAM), u("Heavy traffic jam at Pune, running 4 hours late", "delay", P.PUN), u("ETA revised to 9 Jan due to bad weather", "delay", null, "2027-01-09"),
  u("Sailed from Chennai 27 Dec, ETA Singapore 3 Jan", "departed", P.CHE, "2027-01-03"), u("gaadi kharab ho gayi Indore ke paas", "breakdown", P.IND), u("maal pahunch gaya Delhi", "arrived", P.DEL), u("abhi Nagpur cross kiya, kal subah Hyderabad", "position", P.NAG, "2026-12-29"),
  u("Kal shaam tak Hyderabad pahunch jayega", "position", null, "2026-12-29"), u("Not yet delivered, consignee closed", "delay"), u("Not damaged, all ok, on the way", "position"), u("Road accident ahead, truck standing since morning", "delay"),
  u("Engine overheating, mechanic called", "breakdown"), u("No breakdown now, vehicle repaired and running", "position"), u("Container gate in at Mundra port done", "arrived", P.MUN), u("Departed Jamshedpur by rail 10:40", "departed", P.JAM),
  u("Driver changed, new number 90000 12345", "note"), u("Train halted, waiting for signal near Raipur", "delay", P.RAI), u("Queue at Petrapole, about 40 trucks ahead", "border_wait", P.PET), u("Port congestion at Durban, vessel to wait 4 days", "port_wait", P.DUR),
  u("One pallet broken during loading, photos sent", "damage"), u("Strike at Haldia, no gate movement today", "delay", P.KOL), u("Temperature +7 C in reefer near Mumbai", "condition", P.MUM, null, 7), u("Offloaded flight, cargo will go tomorrow from Delhi Airport", "delay", P.DELA),
  u("Picked up 300 cartons from Coimbatore factory", "picked_up", P.COI), u("Crossed Lusaka, all well", "position", P.LUS), u("Good morning sir", "note"), u("Flight departed Mumbai airport, landing Frankfurt tomorrow", "departed", P.MUMA, "2026-12-29"),
  u("Leakage from drum seen at Ahmedabad", "damage", P.AHM), u("Oil tanker reached Jaipur, waiting for unloading", "arrived", P.JAI),
];
export const UPDATES_HELD_OUT: UpdateSample[] = [
  u("Truck broke down at Jaipur bypass, clutch plate gone", "breakdown", P.JAI), u("Arrived Colombo, discharge starts tomorrow", "arrived", P.CMB), u("Customs asked for more documents, cargo on hold at Chittagong", "customs_hold", P.CTG), u("Chilled cargo temp 4.5 C at Kochi", "condition", P.KOC, null, 4.5),
  u("Consignment handed over to receiver in Kampala", "delivered", P.KAM), u("Fog on highway, vehicle moving slow, reaching Ludhiana 30 dec", "delay", P.LUD, "2026-12-30"), u("Started from Bengaluru at 9 pm", "departed", P.BLR), u("Standing at Attari since yesterday, gate closed", "border_wait", P.ATT),
  u("No berth free at Mundra till Saturday", "port_wait", P.MUN), u("Boxes were crushed when we opened the container", "damage"), u("Currently near Visakhapatnam", "position", P.VIZ), u("Gaadi load ho gayi Raipur mein", "picked_up", P.RAI),
];
