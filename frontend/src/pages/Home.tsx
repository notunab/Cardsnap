import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { ChangeEvent, ReactNode } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Inbox,
  RotateCcw,
  ScanLine,
  Upload,
  Users,
} from "lucide-react";
import { createWorker, PSM } from "tesseract.js";
import CameraCapture from "../components/CameraCapture";
import { cropCard, shrinkPhoto } from "../services/cropCard";
import {
  getContacts,
  addContact as addContactToSupabase,
  updateContact as updateContactInSupabase,
  deleteContact as deleteContactFromSupabase,
} from "../services/contactService";
import { getHistory, addHistory, deleteAllHistory } from "../services/historyService";

/**
 * CardSnap home screen: everything in one file.
 *   1. Data store   (contacts, counts, activity; saved in localStorage)
 *   2. Card parser  (OCR text -> name / company / phone / email)
 *   3. Scan screen  (pick image or use camera -> read -> review -> save)
 *   4. Dashboard    (the UI you see on the home tab)
 * Use it as: <Home />  (no props needed)
 */


/* ================================================================
   1. DATA STORE
   ================================================================ */

/* ---------- Types ---------- */
interface Contact {
  id: string;
  name: string;
  designation?: string;
  company?: string;
  phone?: string;
  email?: string;
  address?: string;
  photo?: string;
  createdAt: number;
}

interface ActivityEntry {
  id: string;
  title: string;
  description?: string;
  at: number;
}

interface State {
  contacts: Contact[];
  totalScans: number;
  totalExports: number;
  activity: ActivityEntry[];
}

/* ---------- Persistence ---------- */
const KEY = "cardsnap:v1";
const EMPTY_STATE: State = { contacts: [], totalScans: 0, totalExports: 0, activity: [] };

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...EMPTY_STATE, ...JSON.parse(raw) } : EMPTY_STATE;
  } catch {
    return EMPTY_STATE;
  }
}

let state: State = load();
const listeners = new Set<() => void>();
let contactsLoaded = false;
let contactsLoading = false;
let historyLoaded = false;
let historyLoading = false;

function commit(next: State) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function log(s: State, title: string, description?: string): State {
  const entry: ActivityEntry = { id: uid(), title, description, at: Date.now() };
  return { ...s, activity: [entry, ...s.activity].slice(0, 200) };
}

/* ---------- Actions ---------- */
const actions = {
  async recordScan() {
    const saved = await addHistory({
      title: "Card scanned",
      description: "Details read from a visiting card",
      status: "scan",
    });
    commit({
      ...state,
      totalScans: state.totalScans + 1,
      activity: [saved, ...state.activity].slice(0, 200),
    });
  },

  async addContact(data: Omit<Contact, "id" | "createdAt">) {
    const contact = await addContactToSupabase(data);
    commit({ ...state, contacts: [contact, ...state.contacts] });

    try {
      const saved = await addHistory({
        title: "Contact added",
        description: [data.name, data.company].filter(Boolean).join(" · "),
        status: "contact",
      });
      commit({ ...state, activity: [saved, ...state.activity].slice(0, 200) });
    } catch (error) {
      console.error("Contact saved, but its history entry could not be saved:", error);
    }
    return contact;
  },

  async updateContact(id: string, patch: Partial<Omit<Contact, "id" | "createdAt">>) {
    const updated = await updateContactInSupabase(id, patch);
    commit({ ...state, contacts: state.contacts.map((c) => (c.id === id ? updated : c)) });
  },

  async deleteContact(id: string) {
    await deleteContactFromSupabase(id);
    commit({ ...state, contacts: state.contacts.filter((c) => c.id !== id) });
  },

  async clearHistory() {
    await deleteAllHistory();
    commit({ ...state, activity: [], totalScans: 0, totalExports: 0 });
  },

  async recordExport(kind: "Excel" | "PDF") {
    const saved = await addHistory({
      title: `${kind} exported`,
      description: `${state.contacts.length} contact${state.contacts.length === 1 ? "" : "s"}`,
      status: "export",
    });
    commit({
      ...state,
      totalExports: state.totalExports + 1,
      activity: [saved, ...state.activity].slice(0, 200),
    });
  },
};

/* ---------- Hook for components ---------- */
function timeAgo(at: number): string {
  const s = Math.floor((Date.now() - at) / 1000);
  if (s < 60) return "Just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}

function useCardSnap() {
  const s = useSyncExternalStore(subscribe, () => state);

  useEffect(() => {
    if (!contactsLoaded && !contactsLoading) {
      contactsLoading = true;
      getContacts()
        .then((contacts) => {
          contactsLoaded = true;
          commit({ ...state, contacts });
        })
        .catch((error) => console.error("Could not load contacts from Supabase:", error))
        .finally(() => { contactsLoading = false; });
    }

    if (!historyLoaded && !historyLoading) {
      historyLoading = true;
      getHistory()
        .then((history) => {
          historyLoaded = true;
          const totalScans = history.filter((entry) => entry.status === "scan").length;
          const totalExports = history.filter((entry) => entry.status === "export").length;
          commit({ ...state, activity: history, totalScans, totalExports });
        })
        .catch((error) => console.error("Could not load history from Supabase:", error))
        .finally(() => { historyLoading = false; });
    }
  }, []);

  return {
    contacts: s.contacts,
    totalScans: s.totalScans,
    totalExports: s.totalExports,
    // Full log with real timestamps, used by the History page
    history: s.activity,
    // Shaped for the Home component's `activity` prop (Recent activity)
    activity: s.activity.map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      time: timeAgo(a.at),
    })),
  };
}

/* ================================================================
   2. CARD PARSER
   ================================================================ */

interface ParsedCard {
  name: string;
  designation: string;
  company: string;
  phone: string;
  email: string;
  address: string;
}


const EMAIL_RE =
  /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/i;

const WEB_RE =
  /(https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|in|net|org|io|co|biz|info|edu|gov)\b/i;

const WEB_WORD_RE =
  /(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+)\.(?:com|in|net|org|io|co|biz|info|edu|gov)\b/i;

const FREE_MAIL =
  /^(gmail|yahoo|outlook|hotmail|rediffmail|icloud|live|aol|proton|protonmail)$/i;

// Indian PIN codes
const PIN_RE = /(?<![0-9૦-૯])[0-9૦-૯]{6}(?![0-9૦-૯])/;
const PIN_LOOSE_RE = /(?<![0-9૦-૯])[0-9૦-૯]{5,6}(?![0-9૦-૯])/;

// "Tagline Here", "Slogan Here", "Your Email" and similar template text is never a real field
const PLACEHOLDER_RE = /\b(slogan|tagline|lorem|ipsum|here|your)\b/i;

// Devanagari, Gujarati, and other Indian scripts
const INDIC_CHAR_RE = /[ऀ-෿]/;
const INDIC_LETTERS_RE = /[ऀ-෿]{2}/;

// Contact and information labels: English, Hindi, Gujarati
const LABEL_RE =
  /^(?:name|full name|contact person|e-?mail(?:\s*(?:id|address))?|email id|email|mail|mobile(?:\s*no\.?)?|mob(?:\s*no\.?)?|phone(?:\s*no\.?)?|ph(?:\s*no\.?)?|tel(?:\s*no\.?)?|telephone|cell(?:\s*no\.?)?|contact(?:\s*no\.?)?|whatsapp|fax|website|web|url|landline|toll\s*free|direct|off|resi|res|office|residence|address|add|location|designation|position|title|company|firm|organi[sz]ation|department|dept|પત્રવ્યવહાર|નામ|મોબાઇલ|મોબાઈલ|ફોન|સંપર્ક|સરનામું|ઈમેલ|ઇમેઇલ|વેબસાઇટ|पता|नाम|मोबाइल|फोन|संपर्क|ईमेल|वेबसाइट|कार्यालय)\s*[:.\-–]\s*/i;

const BARE_LABEL_RE =
  /^(?:name|email|mail|mobile|mob|phone|tel|fax|website|web|url|address|location|નામ|મોબાઇલ|ફોન|સરનામું|ઈમેલ|પતા|नाम|मोबाइल|फोन|ईमेल|पता)$/i;

// JOB DESIGNATIONS
// Short or ambiguous tokens are deliberately left out ("hr", "ca", "area", "engineering"): they also
// appear in names, addresses and company names. Abbreviations such as "Engg" are handled by TITLE_ENGG_RE below.
const TITLE_WORDS =
  /\b(ceo|cto|cfo|coo|cio|cmo|founder|co-?founder|director|managing director|executive director|manager|mgr|general manager|gm|agm|dgm|avp|svp|evp|vp|vice president|president|chairman|chairperson|chairwoman|md|head|team lead|lead|supervisor|partner|consultant|officer|executive|exec|proprietor|proprietress|prop|owner|analyst|architect|developer|programmer|designer|accountant|advocate|lawyer|doctor|physician|surgeon|dentist|professor|teacher|principal|lecturer|coordinator|specialist|advisor|adviser|representative|assistant|asst|senior|sr|junior|jr|deputy|dy|intern|trainer|trainee|technician|operator|secretary|receptionist|administrator|admin|superintendent|pharmacist|hod|bdm|bde|sde|scientist|strategist|associate|sales|marketing|chief|counsel|auditor|inspector|technologist|engineer|engr|hr manager|hr executive|hr head|hr director)\b/i;

// "Sr. Engg", "Service Engineer", "Engg Manager": a qualified engineer / "Engg" title.
// A bare "Engg" ("Shah Engg") is NOT a title: it is usually a company name.
const TITLE_ENGG_RE =
  /\b(?:(?:sr|jr|asst|dy|chief|senior|junior|assistant|deputy|project|site|sales|service|design|production|process|software|civil|electrical|mechanical|quality|maintenance|field|application|technical|general)\.?\s+(?:engg|engr|engineer)|(?:engg|engr)\.?\s*(?:manager|mgr|lead|head|executive|trainee))\b/i;

// Title written with dots: "C.E.O.", "M.D.", "G.M."
const TITLE_DOTTED_RE = /\b(?:c\.\s?e\.\s?o|c\.\s?t\.\s?o|c\.\s?f\.\s?o|c\.\s?o\.\s?o|m\.\s?d|g\.\s?m|d\.\s?g\.\s?m|a\.\s?g\.\s?m)\b\.?/i;

// "Head Office", "Registered Office" are addresses, not designations
const HEAD_OFFICE_RE = /\b(?:head|registered|corporate|branch|regional|sales|works|admin)\s+office\b/i;

// COMPANY / BUSINESS IDENTIFIERS (weak: they only suggest a company)
// Removed on purpose: "india", "indian" (address), "society" (address), "developer(s)" (title), "security".
const COMPANY_WORDS =
  /\b(pvt\.?|private|ltd\.?|limited|llp|llc|inc\.?|incorporated|corp\.?|corporation|company|opc|group|industries|industry|enterprise|enterprises|technologies|technology|tech|technocrats|solutions|systems|software|softech|infotech|IT services|services|service centre|service center|consultancy|consultants|engineering|engineers|enggs|constructions|construction|builders|infrastructure|infra|projects|traders|trading|exports|exporters|imports|importers|distributors|distribution|manufacturers|manufacturing|mfg|mfrs|associates|agency|agencies|ventures|venture|holdings|global|international|labs|laboratories|laboratory|studio|studios|digital|media|communications|telecom|networks|logistics|transport|transports|travels|tours|cargo|couriers|courier|shipping|freight|forwarders|automobiles|automotive|motors|auto|electricals|electrical|electronics|hardware|machinery|machines|machine tools|equipments|equipment|tools|pumps|valves|bearings|cables|fabricators|fabrication|works|workshop|steel|metals|alloys|castings|forgings|cement|ceramics|tiles|granite|marble|paints|plywood|polymers|plastics|rubber|glass|paper|packaging|printing|printers|publishers|pharma|pharmaceuticals|chemicals|fertilizers|fertilisers|pesticides|agro|agri|agriculture|farms|farm|seeds|nursery|dairy|foods|food|bakery|sweets|caterers|catering|restaurant|hotel|hotels|resorts|hospitality|hospital|clinic|diagnostics|pathology|healthcare|medical|medicals|dental|education|academy|institute|school|college|university|classes|coaching|trust|foundation|association|cooperative|co-operative|bank|finance|financial|capital|insurance|securities|realty|properties|property|real estate|estate agents|developers|interior|interiors|decor|decorators|furnishing|furniture|fabrics|textiles|garments|apparels|apparel|fashion|mills|spinning|weaving|dyeing|processors|jewellers|jewelry|jewellery|gems|diamonds|stores|store|mart|emporium|showroom|enterprise|wholesale|retail|sons|brothers|bros|advocates|architects|designers|creations|creation|events|energy|power|solar|petroleum|lubricants|gas|gases|travels|cabs|motors|tyres|tires|trading company)\b/i;

// Company markers that a plain \b-word list cannot match: "& Co.", "& Sons", "Engg Works", "P. Ltd."
const COMPANY_PHRASE_RE =
  /\b(?:engg|engr)\.?\s+(?:works|co|corp|company|services|solutions|industries|enterprises|enterprise|systems|pvt|private|ltd|limited|associates|consultants|corporation|enterprise)\b|(?:&|\band\b)\s*(?:co|sons|brothers|bros|associates|company|co\.)(?=\s|$|[.,])|\bco\.(?=\s|$|,)|\b(?:pvt|private|p)\.?\s*(?:ltd|lid)\b/i;

// Strong legal company identifiers (a line with one of these is a company, never a designation)
const STRONG_COMPANY_RE =
  /\b(?:pvt\.?|private|ltd\.?|limited|llp|llc|inc\.?|incorporated|corp\.?|corporation|company|opc)\b|\b(?:pvt|private|p)\.?\s*lid\b/i;

// Degrees and qualifications printed under a name: "B.Tech. (IIT - Roorkee)", "MBA", "CA"
const DEGREE_RE =
  /\b(?:[bm]\.\s?tech|[bm]\.\s?com|[bm]\.\s?sc|[bm]\.\s?pharm|b\.\s?e\.|m\.\s?e\.|mba|pgdm|bca|mca|llb|llm|ph\.?\s?d|mbbs|diploma|iit|iim)\b/i;

// "Nitin N Bhatt Systems Analyst": a name and a title printed on one line
const NAME_TITLE_SPLIT_RE =
  /^([A-Z][A-Za-z.'’-]*(?:\s+[A-Z][A-Za-z.'’-]*){1,2})\s+((?:(?:senior|sr|jr|junior|assistant|asst|deputy|dy|chief|general|executive|managing|regional|area|project|sales|marketing|technical|systems?|software|business|data|network|hr|it|finance|account|operations?|quality|production|plant|branch|site|service|head)\.?\s+)*(?:manager|analyst|engineer|developer|director|officer|consultant|architect|designer|proprietor|partner|founder|president|secretary|administrator|accountant|supervisor|coordinator|specialist|advisor|ceo|cto|cfo|coo|md))\.?$/i;

// Taglines printed under a logo: "A GATEWAY GROUP VENTURE", "An ISO 9001 company", "Since 1985"
const TAGLINE_RE =
  /^(?:a|an)\s+.+\b(?:venture|group|company|enterprise|initiative|brand|concern|unit|division|subsidiary|initiative|product)$|^(?:a\s+)?(?:member|part|unit|division|subsidiary|product)\s+of\b|\b(?:since|estd?\.?|established)\s*:?\s*\d{4}\b|\biso\s*\d{3,5}\b|\bcertified\b|\bpowered\s+by\b|^(?=(?:\S+\s+){3,}\S)(?!.*\b(?:pvt|ltd|limited|llp|inc|corp|corporation|company)\b)(?=.*\b(?:is|are|your|our|we|you|saved|produced|always|committed|dedicated|trusted)\b).+$/i;

// "Thermal Power Station", "Petrol Station", "Service Station" are not street addresses
const STATION_NONADDR_RE =
  /\b(?:thermal\s+)?power\s+station\b|\b(?:petrol|fuel|service|pumping|generating|sub|police|fire)[\s-]*station\b/gi;

// ADDRESS KEYWORDS: INDIA (broad: used when a line has no company word)
const ADDRESS_WORDS =
  /\b(address|add\.?|p\.\s?o|road|rd\.?|street|st\.?|nagar|marg|rasta|street|lane|cross road|crossroads|highway|nh-\d+|state highway|ring road|main road|bypass|circle|chowk|chauk|junction|bridge|station|railway|bus stand|airport|sector|plot|plot no|survey|survey no|block|building|bldg|tower|towers|floor|flat|room|unit|shop|office|bungalow|house|home|apartment|apt|residency|residences|society|soc|co-op|cooperative|colony|phase|extension|extn|layout|enclave|complex|commercial complex|business centre|business center|business park|IT park|tech park|infocity|industrial estate|industrial area|industrial zone|GIDC|MIDC|SEZ|plaza|estate|market|bazaar|mandi|warehouse|godown|wing|gala|galla|chawl|naka|vihar|bhavan|bhawan|heights|arcade|chambers|mall|square|campus|peth|baug|wadi|near|nr\.?|opposite|opp\.?|behind|beside|above|next to|adjacent|landmark|post office|post|PO|village|gaon|gram|taluka|tal|tehsil|district|dist|city|town|pin|pincode|pin code|postal code|zip code|india|gujarat|maharashtra|rajasthan|madhya pradesh|uttar pradesh|delhi|karnataka|kerala|tamil nadu|tamilnadu|telangana|andhra pradesh|west bengal|bihar|punjab|haryana|odisha|assam|goa|chhattisgarh|jharkhand|uttarakhand|himachal pradesh|jammu|kashmir|puducherry|pondicherry|chandigarh)\b/i;

// ADDRESS STRUCTURE: words that prove a line is a street address (not just a place name inside a company name)
const ADDRESS_STRUCTURE_RE =
  /\b(address|add\.?|p\.\s?o|road|rd\.?|street|st\.?|nagar|marg|rasta|lane|cross road|crossroads|highway|nh-?\d+|state highway|ring road|main road|bypass|circle|chowk|chauk|junction|bridge|station|railway|bus stand|airport|sector|plot|survey|block|building|bldg|tower|towers|floor|flat|room|unit|shop|office|bungalow|house|apartment|apt|residency|residences|society|soc\.?|co-op|colony|phase|extension|extn|layout|enclave|complex|commercial complex|business centre|business center|business park|it park|tech park|infocity|industrial estate|industrial area|industrial zone|gidc|midc|sez|plaza|estate|market|bazaar|mandi|warehouse|godown|wing|gala|galla|chawl|naka|vihar|bhavan|bhawan|heights|arcade|chambers|mall|square|campus|peth|baug|wadi|near|nr\.?|opposite|opp\.?|behind|beside|above|next to|adjacent|landmark|post office|post|village|gaon|gram|taluka|tal|tehsil|district|dist|pin|pincode|pin code|postal code|zip code)\b/i;

// Indian city and location names
const INDIAN_CITY_RE =
  /\b(ahmedabad|amdavad|vadodara|baroda|surat|rajkot|bhavnagar|jamnagar|junagadh|gandhinagar|anand|nadiad|bharuch|ankleshwar|vapi|valsad|mehsana|morbi|gondal|porbandar|navsari|palanpur|patan|bhuj|gandhidham|surendranagar|himmatnagar|godhra|halol|kalol|sanand|dahej|manjalpur|alkapuri|makarpura|gotri|karelibaug|fatehgunj|waghodia|ellisbridge|navrangpura|satellite|vastrapur|prahlad nagar|bopal|maninagar|naroda|vatva|odhav|sarkhej|adajan|vesu|varachha|athwa|udhna|pune|phursungi|saswad|kothrud|hinjewadi|baner|wakad|hadapsar|viman nagar|kharadi|pimpri|chinchwad|shivajinagar|mumbai|bombay|navi mumbai|andheri|bandra|kurla|powai|borivali|kandivali|malad|goregaon|dadar|worli|vashi|panvel|ghatkopar|mulund|vikhroli|chembur|juhu|santacruz|vile parle|parel|byculla|colaba|thane|nashik|nagpur|aurangabad|chhatrapati sambhajinagar|kolhapur|solapur|delhi|new delhi|connaught place|nehru place|karol bagh|dwarka|rohini|saket|lajpat nagar|okhla|noida|greater noida|gurgaon|gurugram|faridabad|ghaziabad|jaipur|jodhpur|udaipur|kota|indore|bhopal|gwalior|jabalpur|lucknow|kanpur|agra|varanasi|prayagraj|allahabad|meerut|chandigarh|panchkula|mohali|ludhiana|amritsar|jalandhar|bengaluru|bangalore|koramangala|whitefield|indiranagar|jayanagar|electronic city|marathahalli|mysore|mysuru|chennai|madras|guindy|adyar|coimbatore|madurai|hyderabad|secunderabad|hitech city|madhapur|gachibowli|banjara hills|visakhapatnam|vizag|vijayawada|kochi|cochin|thiruvananthapuram|trivandrum|kozhikode|kolkata|calcutta|howrah|salt lake|bhubaneswar|cuttack|patna|ranchi|jamshedpur|raipur|guwahati|dehradun|shimla|panaji|margao)\b/i;

// HINDI / GUJARATI COMPANY KEYWORDS
const INDIC_COMPANY_RE =
  /(प्रा\.?\s*लि|प्राइवेट लिमिटेड|लिमिटेड|निगम|कंपनी|कम्पनी|उद्योग|इंडस्ट्री|इंडस्ट्रीज|इण्डस्ट्रीज|एंटरप्राइज|एंटरप्राइजेज|ट्रेडर्स|ट्रेडिंग|स्टोर|एजेंसी|निर्माण|कंस्ट्रक्शन|कन्स्ट्रक्शन|बिल्डर्स|इन्फ्रास्ट्रक्चर|टेक्नोलॉजी|टेक्नोलॉजीज|सॉल्यूशंस|सर्विसेज|सॉफ्टवेयर|मेडिकल|फार्मा|ट्रांसपोर्ट|इलेक्ट्रॉनिक्स|ज्वेलर्स|ज्वेलरी|व्यापार|संस्थान|સંસ્થા|કંપની|પ્રા\.?\s*લિ|પ્રાઇવેટ લિમિટેડ|લિમિટેડ|ઉદ્યોગ|ઇન્ડસ્ટ્રીઝ|એન્ટરપ્રાઇઝ|ટ્રેડર્સ|ટ્રેડિંગ|સ્ટોર|એજન્સી|કન્સ્ટ્રક્શન|બિલ્ડર્સ|ઇન્ફ્રાસ્ટ્રક્ચર|ટેકનોલોજી|સોલ્યુશન્સ|સર્વિસિસ|સોફ્ટવેર|મેડિકલ|ટ્રાન્સપોર્ટ|ઇલેક્ટ્રોનિક્સ|જ્વેલર્સ|જ્વેલરી|વેપાર|ઉદ્યોગો)/i;

// HINDI / GUJARATI DESIGNATIONS
const INDIC_TITLE_RE =
  /(निदेशक|डायरेक्टर|प्रबंध निदेशक|प्रबंधक|मैनेजर|संचालक|मालिक|प्रोप्राइटर|प्रोपराइटर|अध्यक्ष|चेयरमैन|संस्थापक|सह-संस्थापक|इंजीनियर|अभियंता|विक्रय प्रबंधक|बिक्री प्रबंधक|लेखाकार|सलाहकार|डिजाइनर|अधिकारी|कर्मचारी|सचिव|प्रोफेसर|शिक्षक|डॉक्टर|વેચાણ મેનેજર|ડિરેક્ટર|મેનેજિંગ ડિરેક્ટર|પ્રબંધક|મેનેજર|સંચાલક|માલિક|પ્રોપ્રાઇટર|પ્રોપ્રાયટર|અધ્યક્ષ|ચેરમેન|સ્થાપક|સહ-સ્થાપક|એન્જિનિયર|લેખાકાર|સલાહકાર|ડિઝાઇનર|અધિકારી|સેક્રેટરી|પ્રોફેસર|શિક્ષક|ડોક્ટર|એકાઉન્ટ મેનેજર)/i;

// HINDI / GUJARATI ADDRESS KEYWORDS
const INDIC_ADDRESS_RE =
  /(पता|कार्यालय|ऑफिस|दफ्तर|निवास|मकान|घर|भवन|बिल्डिंग|फ्लैट|मंजिल|मज़िल|तल|रोड|सड़क|मार्ग|गली|चौराहा|चौक|नगर|नगरी|सोसायटी|कॉलोनी|अपार्टमेंट|परिसर|कॉम्प्लेक्स|प्लॉट|प्लाट|सर्वे|नंबर|नं\.?|निकट|पास|सामने|पीछे|विपरीत|गांव|ग्राम|पोस्ट|तहसील|तालुका|जिला|जिल्हा|पिन|भारत|गुजरात|महाराष्ट्र|राजस्थान|दिल्ली|मध्य प्रदेश|उत्तर प्रदेश|अहमदाबाद|वडोदरा|बड़ौदा|सूरत|राजकोट|मुंबई|पुणे|नाशिक|સરસનામું|સરનામું|ઓફિસ|કાર્યાલય|રહેઠાણ|મકાન|ભવન|બિલ્ડિંગ|ફ્લેટ|માળ|તળ|રોડ|માર્ગ|શેરી|ચોક|નગર|સોસાયટી|કોલોની|એપાર્ટમેન્ટ|પરિસર|કોમ્પ્લેક્સ|પ્લોટ|સર્વે|નંબર|નં\.?|નજીક|પાસે|સામે|પાછળ|ગામ|ગ્રામ|પોસ્ટ|તાલુકો|જિલ્લો|પિન|ભારત|ગુજરાત|મહારાષ્ટ્ર|રાજસ્થાન|અમદાવાદ|વડોદરા|બડોદરા|સુરત|રાજકોટ|મુંબઈ|પુણે|નાસિક)/i;

// Person-name honorifics
const INDIC_NAME_PREFIX_RE =
  /^(?:श्रीमान|श्रीमती|श्री|सुश्री|कुमारी|प्रोफेसर|डॉ|डॉक्टर|प्रो|श्री|શ્રીમતી|શ્રીમાન|શ્રી|કુમારી|સુશ્રી|ડૉ|ડોક્ટર|પ્રો)(?:[.:\-–]|\s)+/;

/** "प्रो. मयंक जैन": a prefix followed by something that can be a name. */
const hasPrefixedName = (l: string) =>
  INDIC_NAME_PREFIX_RE.test(l) && l.replace(INDIC_NAME_PREFIX_RE, "").trim().length >= 2;

/** True when a line of Indian-script text looks like real words and not OCR noise. */
function isRealIndic(l: string): boolean {
  const compact = l.replace(/\s/g, "");
  const letters = (compact.match(/[\p{L}\p{M}]/gu) || []).length;
  return INDIC_LETTERS_RE.test(l) && letters >= 3 && letters / compact.length >= 0.7;
}

/** Strip OCR junk characters from the ends of a line and squash spaces.
 *  Uses Unicode classes so Hindi / Gujarati letters and their vowel signs survive. */
const clean = (s: string) =>
  s
    .replace(/[|~=•·«»¦]+/g, " ")
    // a lone "_" is OCR noise, but "nn_bhatt2001" (inside an email / username) is real
    .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}+(@]+|[^\p{L}\p{M}\p{N}).@]+$/gu, "")
    .trim();

/** "JOHN SMITH" -> "John Smith". Mixed-case text is left alone. */
const toTitle = (s: string) =>
  /[A-Za-z]/.test(s) && s === s.toUpperCase()
    ? s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase())
    : s;

/** Fix the usual OCR slips around emails and websites before we search for them. */
function fixOcr(text: string): string {
  return text
    .replace(/\(\s*at\s*\)|\[\s*at\s*\]/gi, "@")
    // common OCR slips in the mail domain: "gmail.corn", "gmai1.com", "yahoo.co.in" kept intact
    .replace(/(@[a-z0-9-]+\.)corn\b/gi, "$1com")
    .replace(/@(gmai[1l]|gmial|gamil|gmaill)\./gi, "@gmail.")
    .replace(/@(yah00|yahho|yaho)\./gi, "@yahoo.")
    .replace(/@(hotmai[1l]|hotmial)\./gi, "@hotmail.")
    .replace(/(?<=[\w.])[ \t]*[©®][ \t]*(?=\w)/g, "@")
    .replace(/(?<=\w)[ \t]*@[ \t]*(?=\w)/g, "@")
    .replace(/(@[a-z0-9-]+)[,;][ \t]*(com|in|net|org|co)\b/gi, "$1.$2")
    .replace(/(@[a-z0-9-]+)[ \t]+\.[ \t]*(com|in|net|org|co)\b/gi, "$1.$2")
    // "WWW. axisbank. com" -> "www.axisbank.com"
    .replace(/\bwww\s*\.\s*/gi, "www.")
    .replace(/(www\.[a-z0-9-]+)\s*\.\s*(com|in|net|org|io|co)\b/gi, "$1.$2");
}

/** Every phone-looking number (10 to 13 digits) in a line. */
function findPhones(line: string): string[] {
  const found = line.match(/\+?\d[\d\s().-]{7,}\d/g) || [];
  return found
    .flatMap((m) => m.split(/\s{2,}|\s[-–/|]\s/))
    .map((m) => m.trim())
    .filter((m) => {
      const n = m.replace(/\D/g, "").length;
      return n >= 10 && n <= 13;
    });
}

/** Logo / website / tagline that OCR turned into symbols,
 *  e.g. "1111૯51160]4)/41110૯।1૯૯1॥10થાં." */
function isNoise(l: string): boolean {
  const junk = (l.match(/[\][{}\\|<>*^~=॥।/]/g) || []).length;
  const mixedDigits = /[0-9][૦-૯]|[૦-૯][0-9]/.test(l);
  // phones are removed before this check, so a 7+ digit run left over is a misread website/QR
  const longDigitRun = /[0-9૦-૯]{7,}/.test(l);
  // Indic letters glued to Latin digits more than once: "प्3ि [शुं650.587708(0506..."
  const glued = (l.match(/[\u0900-\u0DFF][0-9]|[0-9][\u0900-\u0DFF]/g) || []).length >= 2;
  // a damaged phone number ("+9। 98765 4320"): 8+ digits in one run that the phone finder rejected
  const damagedPhone = (l.match(/[0-9૦-૯][0-9૦-૯\s.-]*[0-9૦-૯]/g) || []).some(
    (run) => (run.match(/[0-9૦-૯]/g) || []).length >= 8
  );
  return junk >= 3 || mixedDigits || longDigitRun || glued || damagedPhone;
}

/** Honorific / family-name endings that mark a line as a person's name ("હરેશભાઈ ડોબરીયા"). */
const PERSON_HINT_RE = /(ભા[ઈઇ]|બેન|કુમાર|भाई|बहन|कुमार|શ્રીમતી|श्रीमती)/;

/** Drop trailing OCR junk words from a name line ("રાજાણી ્રીવા", "Smith ! 5"). */
function trimNameNoise(line: string): string {
  const words = line.split(/\s+/).filter(Boolean);
  while (words.length > 0) {
    const w = words[words.length - 1];
    if (/^\p{L}[\p{L}\p{M}.'’-]*$/u.test(w) && [...w].length >= 2) break;
    words.pop();
  }
  return words.join(" ");
}

/** Latin text that is clearly OCR garbage: "gRAARAA", or long words with no vowel. */
function looksGarbled(s: string): boolean {
  return s.split(/\s+/).some(
    (w) =>
      (/[a-z][A-Z]/.test(w) && !/^Mc/.test(w) && !/^[A-Za-z]?(?:[A-Z][a-z]+){1,4}$/.test(w)) ||
      (/^[A-Za-z]{4,}$/.test(w) && !/[aeiouy]/i.test(w))
  );
}

/**
 * Merge fields independently, but by voting: a value that several OCR passes
 * agree on beats a single long-looking guess. Low-confidence passes are ignored,
 * and so is the English pass for text fields when the card is in another language
 * (the English model only produces garbage on Gujarati / Hindi letters).
 */
function mergeParsed(
  results: { parsed: ParsedCard; confidence: number; lang: string }[],
  primaryLang: string
): ParsedCard {
  const out: ParsedCard = { name: "", designation: "", company: "", phone: "", email: "", address: "" };
  const TEXT_FIELDS: (keyof ParsedCard)[] = ["name", "designation", "company", "address"];

  (Object.keys(out) as (keyof ParsedCard)[]).forEach((key) => {
    const votes = new Map<string, { value: string; best: number; count: number }>();

    for (const r of results) {
      const value = r.parsed[key].trim();
      if (!value || r.confidence < 35) continue;
      if (TEXT_FIELDS.includes(key) && r.lang !== primaryLang && r.confidence < 65) continue;

      const quality = fieldQuality(key, value);
      if (quality < 0) continue;

      const id = value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      const weighted = quality + r.confidence * 0.4;
      const prev = votes.get(id);
      votes.set(
        id,
        prev
          ? { value: prev.value, best: Math.max(prev.best, weighted), count: prev.count + 1 }
          : { value, best: weighted, count: 1 }
      );
    }

    // A fuller reading ("श्रीराम कंस्ट्रक्शन कंपनी", the whole address) inherits the votes of
    // the partial readings it contains, so incomplete lines cannot win just by being common.
    if (key === "address" || key === "company") {
      const entries = [...votes.entries()];
      for (const [id, v] of entries) {
        let extra = 0;
        for (const [otherId, other] of entries) {
          if (otherId !== id && otherId.length >= 4 && id.includes(otherId)) extra += other.count;
        }
        v.count += extra;
      }
    }

    let bestScore = -Infinity;
    for (const v of votes.values()) {
      const s = v.best + (v.count - 1) * 12;
      if (s > bestScore) {
        bestScore = s;
        out[key] = v.value;
      }
    }
  });

  // Digits are read reliably by the English model, but the Hindi/Gujarati model sometimes
  // drops one ("39002"). If any pass saw the full 6-digit PIN, repair the address with it.
  const pinCounts = new Map<string, number>();
  for (const r of results) {
    if (r.confidence < 35) continue;
    for (const m of r.parsed.address.match(/(?<![0-9])[0-9]{6}(?![0-9])/g) || []) {
      pinCounts.set(m, (pinCounts.get(m) || 0) + 1);
    }
  }
  const topPin = [...pinCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (topPin && out.address && !out.address.includes(topPin)) {
    out.address = out.address.replace(/(?<![0-9])[0-9]{5}(?![0-9])/g, (m) =>
      topPin.startsWith(m) ? topPin : m
    );
  }

  return out;
}

function fieldQuality(key: keyof ParsedCard, value: string): number {
  const words = value.split(/\s+/).filter(Boolean);
  const letters = (value.match(/[\p{L}\p{M}]/gu) || []).length;
  const mixed = /[A-Za-z]/.test(value) && INDIC_CHAR_RE.test(value);
  if (key === "name") {
    if (
      mixed || /\d|@/.test(value) || words.length < 2 || words.length > 4 ||
      looksGarbled(value) || WEB_RE.test(value) || words.some((w) => /^\p{M}/u.test(w))
    ) return -100;
    
const realWords = words.filter(
  (w) => [...w.replace(/\./g, "")].length >= 2
);
const initials = words.filter((w) => /^[A-Z]\.?$/i.test(w));

if (
  realWords.length < 1 ||
  realWords.length + initials.length < 2 ||
  letters < 5 ||
  PLACEHOLDER_RE.test(value)
) return -50;

    return 10 + Math.min(12, letters) + words.length * 3;
  }
  if (key === "company") {
    // business-type words only disqualify a line that has no legal suffix ("Shah Services Pvt Ltd" is fine)
    const descriptor = /\b(jewellery|jewelry|boutique|manufacturer|distributor|dealer|retailer|wholesaler)\b/i;
    if (
      mixed || /\d|@/.test(value) || PLACEHOLDER_RE.test(value) ||
      (descriptor.test(value) && !STRONG_COMPANY_RE.test(value)) ||
      TAGLINE_RE.test(value.trim()) || (DEGREE_RE.test(value) && !STRONG_COMPANY_RE.test(value)) || looksGarbled(value)
    ) return -100;
    return (COMPANY_WORDS.test(value) || INDIC_COMPANY_RE.test(value) ? 30 : 0) + Math.min(20, letters) + Math.min(4, words.length) * 2;
  }
  if (key === "designation") return (TITLE_WORDS.test(value) || INDIC_TITLE_RE.test(value) ? 20 : 0) + Math.min(12, letters);
  if (key === "phone") return value.replace(/\D/g, "").length >= 10 ? 30 : -100;
  if (key === "email") return EMAIL_RE.test(value) ? 30 : -100;
  return letters + (PIN_LOOSE_RE.test(value) ? 8 : 0);
}

/** True when every word of a line is itself a title word ("Senior Manager"): then it is not a person's name. */
const isTitleWordsOnly = (l: string) =>
  l.trim().split(/\s+/).every((w) => TITLE_WORDS.test(w));

/** Best-effort guess. The review screen lets the user fix anything it gets wrong. */

function parseCard(rawText: string): ParsedCard {
  const result: ParsedCard = {
    name: "",
    designation: "",
    company: "",
    phone: "",
    email: "",
    address: "",
  };

  // Every segment remembers which column (left/right) of the card it came from.
  const segs: { text: string; col: number }[] = fixOcr(rawText)
    .split(/\r?\n/)
    .flatMap((line) => {
      // "Wiring | Installation | Service" style taglines carry nothing useful
      if (
        (line.match(/\|/g) || []).length >= 2 &&
        !EMAIL_RE.test(line) &&
        findPhones(line).length === 0
      ) {
        return [];
      }
      // Tesseract leaves big gaps between columns: split there so the logo
      // column and the details column do not get glued into one line
      return line.split(/\s{3,}/).map((text, col) => ({ text, col }));
    })
    .map(({ text, col }) => ({
      // a map-pin / phone icon misread as a lone zero ("० प्लॉट नं. 45") is dropped
      text: clean(text).replace(/^[०૦0]\s+(?=\p{L})/u, ""),
      col,
    }))
    .filter((seg) => seg.text.length > 1);

  const rest: string[] = [];
  const phones: { p: string; score: number; col: number }[] = [];
  const colOf = new Map<string, number>();
  let webWord = "";

  for (const { text: raw, col } of segs) {
    let rem = raw;

    const email = raw.match(EMAIL_RE);
    if (email) {
      if (!result.email) result.email = email[0].toLowerCase();
      rem = rem.replace(email[0], " ");
    }

    for (const p of findPhones(rem)) {
      const digits = p.replace(/\D/g, "");
      const score =
        (p.startsWith("+") ? 2 : 0) +
        (/\b(mob|mobile|cell)\b|^m\b/i.test(raw) ? 2 : 0) +
        (/^(91)?[6-9]\d{9}$/.test(digits) ? 3 : 0) -
        (/\bfax\b/i.test(raw) ? 3 : 0) -
        (/^(?:91)?(?:1800|1860)/.test(digits) || /toll\s*free/i.test(raw) ? 3 : 0);

      phones.push({ p, score, col });
      rem = rem.replace(p, " ");
    }

    rem = clean(rem).replace(LABEL_RE, "").trim();
    if (!rem || BARE_LABEL_RE.test(rem)) continue;

    // PIN printed with a space ("Mumbai - 400 093") becomes one 6-digit PIN
    if (INDIAN_CITY_RE.test(rem) || /\bpin\b/i.test(rem)) {
      rem = rem.replace(/(?<![\d+])(\d{3})[ ](\d{3})(?!\d)/g, "$1$2");
    }

    if (WEB_RE.test(rem)) {
      const web = rem.match(WEB_WORD_RE);
      if (web && !webWord) webWord = web[1];
      continue;
    }

    // symbols/digits that used to be a logo or website: not useful text
    if (isNoise(rem)) continue;

    // qualifications ("B.Tech. (IIT - Roorkee)") carry no contact field
    if (DEGREE_RE.test(rem) && !STRONG_COMPANY_RE.test(rem)) continue;

    // "Nitin N Bhatt Systems Analyst" -> name line + designation line
    const nt = NAME_TITLE_SPLIT_RE.exec(rem);
    if (nt && !isTitleWordsOnly(nt[1]) && !COMPANY_WORDS.test(nt[1]) && !ADDRESS_STRUCTURE_RE.test(nt[1])) {
      for (const part of [nt[1], nt[2]]) {
        rest.push(part);
        if (!colOf.has(part)) colOf.set(part, col);
      }
      continue;
    }

    if (/[A-Za-z]{2}/.test(rem) || isRealIndic(rem) || PIN_LOOSE_RE.test(rem)) {
      rest.push(rem);
      if (!colOf.has(rem)) colOf.set(rem, col);
    }
  }

  const isCompanyLine = (l: string) =>
    COMPANY_WORDS.test(l) || COMPANY_PHRASE_RE.test(l) || INDIC_COMPANY_RE.test(l);

  // "Company Secretary" is a title even though it contains the word "company"
  const withoutTitlePhrases = (l: string) => l.replace(/company\s+secretary/i, "secretary");

  // A title such as "Manager Technical Services" must stay a designation unless the
  // line carries a legal company suffix (Pvt Ltd, LLP, Inc ...). The title has to be
  // one of the first two words, so "Sales Solutions Pvt Ltd" or "Shah Services" stay companies.
  const titleBeatsCompany = (l: string) => {
    const t = withoutTitlePhrases(l);
    if (STRONG_COMPANY_RE.test(t) || COMPANY_PHRASE_RE.test(t)) return false;
    const firstTwo = t.trim().split(/\s+/).slice(0, 2).join(" ");
    return TITLE_WORDS.test(firstTwo) || TITLE_ENGG_RE.test(t) || TITLE_DOTTED_RE.test(firstTwo);
  };

  const isTitleLine = (l: string) =>
    (TITLE_WORDS.test(l) || TITLE_ENGG_RE.test(l) || TITLE_DOTTED_RE.test(l) || INDIC_TITLE_RE.test(l)) &&
    !hasPrefixedName(l);

  // Is this line a real street address? Words like "India", "Surat" or "Mumbai"
  // alone are not enough when the line is clearly a company name ("Surat Diamond Co.").
  const isAddressLine = (l0: string) => {
    const l = l0.replace(STATION_NONADDR_RE, " ");
    const structure =
      ADDRESS_STRUCTURE_RE.test(l) ||
      INDIC_ADDRESS_RE.test(l) ||
      PIN_LOOSE_RE.test(l);
    const cityOnly = !structure && INDIAN_CITY_RE.test(l);

    // "AspenTech India Pvt. Ltd." / "Mumbai Traders" are companies, not addresses.
    if (!structure && (STRONG_COMPANY_RE.test(l) || (isCompanyLine(l) && !/\d/.test(l)))) {
      return false;
    }

    return structure || cityOnly || (!isCompanyLine(l) && ADDRESS_WORDS.test(l));
  };

  // OCR often joins the company and the first address fragment on one line:
  // "Axis Bank Ltd. 7 Geet Gunjan Dayal Baug Society". Split right after the legal suffix.
  const COMPANY_SUFFIX_RE =
    /\b(?:private\s+limited|public\s+limited|pvt\.?\s*ltd\.?|pvt\.?\s*lid\.?|limited|ltd\.?|llp|llc|incorporated|inc\.?|corporation|corp\.?|company)(?=[\s,;|]|$)/i;

  for (let i = 0; i < rest.length; i++) {
    const line = rest[i];
    const suffix = COMPANY_SUFFIX_RE.exec(line);
    if (!suffix) continue;

    const splitAt = suffix.index + suffix[0].length;
    const companyPart = line.slice(0, splitAt).trim().replace(/[,;\s]+$/, "");
    const addressPart = line.slice(splitAt).replace(/^[\s,;|•–—-]+/, "").trim();

    // the leftover must look like an address: structure words, a city, a PIN,
    // or a house / plot number at the start ("7 Geet Gunjan ...", "Plot 12 ...")
    const addressEvidence =
      ADDRESS_STRUCTURE_RE.test(addressPart) ||
      INDIC_ADDRESS_RE.test(addressPart) ||
      PIN_LOOSE_RE.test(addressPart) ||
      INDIAN_CITY_RE.test(addressPart) ||
      /^[A-Za-z]?-?\d+[A-Za-z]?\s*[,/.\-]?\s*\p{L}/u.test(addressPart);

    if (companyPart.length >= 3 && addressPart.length >= 3 && addressEvidence) {
      rest.splice(i, 1, companyPart, addressPart);
      i++;
    }
  }

  const take = (pred: (l: string) => boolean) => {
    const i = rest.findIndex(pred);
    return i === -1 ? "" : rest.splice(i, 1)[0];
  };

  // 1. Extract designation before company detection.
  result.designation = take(
    (l) =>
      isTitleLine(l) &&
      (!isCompanyLine(l) || titleBeatsCompany(l)) &&
      !HEAD_OFFICE_RE.test(l) &&
      !/\d/.test(l) &&
      l.split(" ").length <= 7
  );

  // Strip stray 1-2 character symbols OCR puts in front of Indic titles ("દ. પ્રોપ્રાયટર")
  if (INDIC_CHAR_RE.test(result.designation)) {
    result.designation = result.designation.replace(/^(?:\S{1,2}\s+)+/, "");
  }

  // 2. Collect all address-related lines, including city/state/PIN.
  const addressParts: string[] = [];

  for (let i = rest.length - 1; i >= 0; i--) {
    const line = rest[i];
    const hasPin = PIN_LOOSE_RE.test(line);

    if (isAddressLine(line) || hasPin) {
      addressParts.unshift(rest.splice(i, 1)[0]);
    }
  }

  // Include nearby address continuation lines when a PIN code is found.
  if (addressParts.some((l) => PIN_LOOSE_RE.test(l))) {
    for (let i = rest.length - 1; i >= 0; i--) {
      const line = rest[i];
      if (
        !isCompanyLine(line) &&
        !isTitleLine(line) &&
        !PLACEHOLDER_RE.test(line) &&
        (/[A-Za-z]/.test(line) || isRealIndic(line)) &&
        !/\b\d{10,13}\b/.test(line)
      ) {
        if (
          INDIC_ADDRESS_RE.test(line) ||
          ADDRESS_WORDS.test(line) ||
          PIN_LOOSE_RE.test(line)
        ) {
          addressParts.unshift(rest.splice(i, 1)[0]);
        }
      }
    }
  }

  result.address = [...new Set(addressParts)].join(", ");

  // 3. Company: first join adjacent logo fragments. Many visiting cards
  // print brand names vertically, so OCR returns lines such as "Silver" /
  // "And" / "Gems" instead of one phrase.
  const isBrandFragment = (line: string) =>
    /^[A-Za-z][A-Za-z&.'’-]{1,24}$/.test(line) &&
    !isTitleLine(line) && !isAddressLine(line) && !PLACEHOLDER_RE.test(line) &&
    !/^(?:a|the|of|for|in|at|to)$/i.test(line);
  // Business-type taglines and "A Gateway Group Venture" style lines are never the brand name.
  const descriptorLine = (line: string) =>
    /\b(jewellery|jewelry|boutique|manufacturer|distributor|dealer|retailer|wholesaler)\b/i.test(line) ||
    TAGLINE_RE.test(line.trim());

  // Prefer a multi-line brand over a business-type tagline such as
  // "A JEWELLERY BOUTIQUE".
  let bestBrand = "";
  let bestBrandScore = -1;
  for (let i = 0; i < rest.length; i++) {
    if (!isBrandFragment(rest[i])) continue;
    const parts: string[] = [];
    for (let j = i; j < Math.min(rest.length, i + 4); j++) {
      if (!isBrandFragment(rest[j])) break;
      parts.push(rest[j]);
      if (parts.length >= 2) {
        const candidate = parts.join(" ");
        const letters = (candidate.match(/[A-Za-z]/g) || []).length;
        const score = letters + parts.length * 3 + (/\b(and|&|of)\b/i.test(candidate) ? 3 : 0);
        if (letters >= 7 && score > bestBrandScore) {
          bestBrand = candidate;
          bestBrandScore = score;
        }
      }
    }
  }

  if (bestBrand) {
    result.company = bestBrand;
    const used = bestBrand.split(" ");
    const first = rest.findIndex((line, index) =>
      used.every((part, offset) => rest[index + offset] === part)
    );
    if (first >= 0) rest.splice(first, used.length);
  }

  // If no stacked logo was found, use a recognised company-name anchor,
  // but never mistake a product/business-type tagline for the brand.
  if (!result.company) {
    // A line with a legal suffix ("Axis Bank Ltd.") beats a line with only a weak company word.
    const usable = (line: string) =>
      isCompanyLine(line) && !descriptorLine(line) && !/@/.test(line) &&
      (!isTitleLine(line) || STRONG_COMPANY_RE.test(line));
    let companyAnchor = rest.findIndex((line) => usable(line) && STRONG_COMPANY_RE.test(line));
    if (companyAnchor === -1) companyAnchor = rest.findIndex((line) => usable(line));
    if (companyAnchor !== -1) {
      let company = rest[companyAnchor];
      let brandIdx = -1;

      // Logos often print the brand on its own line above the business type
      // ("श्रीराम" / "कंस्ट्रक्शन कंपनी"). Look at the two lines before the anchor.
      if (INDIC_CHAR_RE.test(company)) {
        for (let back = 1; back <= 2 && companyAnchor - back >= 0; back++) {
          const prev = rest[companyAnchor - back];
          const prevLetters = [...prev].filter((c) => /[\p{L}\p{M}]/u.test(c)).length;
          if (
            isRealIndic(prev) &&
            !/\s/.test(prev) &&
            prevLetters >= 4 &&
            !isAddressLine(prev) &&
            !isTitleLine(prev) &&
            !PLACEHOLDER_RE.test(prev)
          ) {
            brandIdx = companyAnchor - back;
            company = `${prev} ${company}`;
            break;
          }
        }
      }

      rest.splice(companyAnchor, 1);
      if (brandIdx !== -1) rest.splice(brandIdx, 1);
      result.company = company;
    }
  }

  // 4. Name: rank person-name candidates without relying on the next line.
  // Designations, companies and addresses have already been extracted from `rest`,
  // so looking at rest[idx + 1] here is unreliable and can reward the wrong candidate.
  const emailParts = (result.email.split("@")[0] || "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((part) => part.length >= 3);

  let bestIdx = -1;
  let bestScore = -Infinity;
  let bestName = "";

  rest.forEach((rawLine, idx) => {
    const l = trimNameNoise(rawLine).replace(/\s+/g, " ").trim();
    if (!l) return;

    if (
      /\d|@/.test(l) ||
      isTitleLine(l) ||
      isCompanyLine(l) ||
      isAddressLine(l) ||
      PLACEHOLDER_RE.test(l) ||
      WEB_RE.test(l) ||
      looksGarbled(l) ||
      /निर्माण|डिजाइन|परामर्श|ડિઝાઇન|પરામર્શ|વાયરિંગ|ઇન્સ્ટોલેશન|મેન્ટેનન્સ|સર્વિસ/.test(l)
    ) return;

    if (/[A-Za-z]/.test(l) && INDIC_CHAR_RE.test(l)) return;

    const withoutPrefix = l.replace(INDIC_NAME_PREFIX_RE, "").trim();
    const words = withoutPrefix.split(/\s+/).filter(Boolean);
    const letterCount = (withoutPrefix.match(/[\p{L}\p{M}]/gu) || []).length;

    if (letterCount < 5 || words.length < 2 || words.length > 4) return;

    // Accept formats such as "Nitin N Bhatt", "R. K. Shah",
    // "D. S. Mishra" and "Anand Prakash".
    const initials = words.filter((word) => /^[A-Za-z]\.?$/.test(word));
    const realWords = words.filter((word) => [...word.replace(/\./g, "")].length >= 2);

    if (realWords.length < 1 || realWords.length + initials.length < 2) return;
    if (!words.every((word) => /^\p{L}[\p{L}\p{M}.'’-]*$/u.test(word))) return;

    let score = 12 + Math.min(14, letterCount) + words.length * 3;

    if (words.length === 2) score += 5;
    if (words.length === 3) score += 8;
    if (words.length === 4) score -= 2;

    score += initials.length * 5;

    if (hasPrefixedName(l)) score += 12;
    if (PERSON_HINT_RE.test(l)) score += 8;

    // Email is supporting evidence only; it cannot outweigh all other signals.
    const candidate = withoutPrefix.toLowerCase().replace(/[^a-z]/g, "");
    const matchingEmailParts = emailParts.filter((part) => candidate.includes(part)).length;
    score += matchingEmailParts * 7;
    if (emailParts.length >= 2 && emailParts.every((part) => candidate.includes(part))) {
      score += 8;
    }

    if (/^[A-Z][a-z]/.test(withoutPrefix)) score += 2;
    if (withoutPrefix === withoutPrefix.toUpperCase() && /[A-Z]/.test(withoutPrefix)) {
      score += 1;
    }
    if (words.some((word) => word.length > 18)) score -= 8;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
      bestName = withoutPrefix;
    }
  });

  let nameCol: number | undefined;
  if (bestIdx !== -1) {
    nameCol = colOf.get(rest[bestIdx]);
    rest.splice(bestIdx, 1);
    result.name = bestName;
  }

  result.name = toTitle(result.name.replace(INDIC_NAME_PREFIX_RE, "").trim());

  // Cards with two columns or two people: prefer the phone printed in the same column as the name
  if (nameCol !== undefined) {
    for (const ph of phones) if (ph.col === nameCol) ph.score += 1;
  }
  phones.sort((a, b) => b.score - a.score);
  result.phone = phones[0]?.p ?? "";

  // Capture readable English brand names (for example, "Silver And Gems").
  if (!result.company) {
    const brand = rest.find((line) => {
      const words = line.split(/\s+/).filter(Boolean);
      const latinLetters = (line.match(/[A-Za-z]/g) || []).length;
      return words.length >= 2 && words.length <= 6 && latinLetters >= 7 &&
        !INDIC_CHAR_RE.test(line) && !isTitleLine(line) && !isAddressLine(line) &&
        !PLACEHOLDER_RE.test(line) && !descriptorLine(line) && !looksGarbled(line) && !/\d/.test(line);
    });
    if (brand) result.company = rest.splice(rest.indexOf(brand), 1)[0];
  }

  // 5. Join consecutive Indic-script company-name fragments.
  if (!result.company) {
    const companyCandidates = rest.filter(
      (l) =>
        [...l.replace(/\s/g, "")].length >= 5 && // ignore tiny noise fragments
        isRealIndic(l) &&
        !isAddressLine(l) &&
        !isTitleLine(l) &&
        !PLACEHOLDER_RE.test(l) &&
        !/निर्माण|डिजाइन|परामर्श|ડિઝાઇન|પરામર્શ/.test(l) &&
        !/\d/.test(l) &&
        // a brand is 1-3 clean words: no commas/"!" inside, not a sentence, not a person or "(village)"
        l.split(/\s+/).length <= 3 &&
        l.split(/\s+/).every((w) => /^[\p{L}\p{M}][\p{L}\p{M}.&-]*$/u.test(w)) &&
        !PERSON_HINT_RE.test(l) &&
        !/^\(.*\)$/.test(l)
    );

    if (companyCandidates.length) {
      result.company = companyCandidates.slice(0, 2).join(" ");
    }
  }

  // 6. English company fallback.
  if (!result.company) {
    result.company = take(
      (l) =>
        !isAddressLine(l) &&
        !isTitleLine(l) &&
        !descriptorLine(l) &&
        !INDIC_CHAR_RE.test(l) &&
        !looksGarbled(l) &&
        l === l.toUpperCase() &&
        /[A-Z]{3}/.test(l)
    );
  }

  // 7. Email/website domain fallback ("gsecurelabs.com" -> "Gsecure Labs").
  if (!result.company) {
    const emailWord = result.email.split("@")[1]?.split(".")[0] ?? "";
    const word = [emailWord, webWord].find(
      (w) => w && !FREE_MAIL.test(w)
    );

    if (word) result.company = prettyDomain(word);
  }

  result.name = toTitle(result.name);
  result.designation = toTitle(result.designation);
  result.phone = formatIndianPhone(result.phone);

  return result;
}

/** "gsecurelabs" -> "Gsecure Labs", "axisbank" -> "Axis Bank", "acme" -> "Acme". */
function prettyDomain(word: string): string {
  const w = word.toLowerCase().replace(/[-_]+/g, " ");
  const suffix = w.match(
    /^(.{3,}?)(labs?|tech|technologies|soft|software|systems|solutions|infotech|industries|enterprises|group|bank|finance|capital|pharma|motors|exports|traders|consultancy|consultants|services|engineering|engineers|constructions|builders|realty|jewellers|jewels|foods|textiles|plastics|chemicals|electricals|electronics|logistics|infra|networks|media|digital|studio|designs|interiors)$/
  );
  const parts = suffix && !/\s/.test(w) ? [suffix[1], suffix[2]] : w.split(/\s+/);
  return parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(" ");
}

/** Indian mobiles are shown as "+91 98765 43210"; anything else is left exactly as read. */
function formatIndianPhone(p: string): string {
  const digits = p.replace(/\D/g, "");
  const local =
    digits.length === 12 && digits.startsWith("91") ? digits.slice(2)
    : digits.length === 11 && digits.startsWith("0") ? digits.slice(1)
    : digits.length === 10 ? digits
    : "";
  if (/^[6-9]\d{9}$/.test(local)) return `+91 ${local.slice(0, 5)} ${local.slice(5)}`;
  return p.trim();
}


/* ================================================================
   3. SCAN SCREEN
   ================================================================ */

type Step = "pick" | "reading" | "review";

interface ScanProps {
  /** Called after a contact is saved (e.g. navigate("/")) */
  onDone?: () => void;
  /** Called when the user taps the back arrow on the first step */
  onCancel?: () => void;
}

const EMPTY_FORM: ParsedCard = { name: "", designation: "", company: "", phone: "", email: "", address: "" };

/**
 * Languages the scanner can read. Each choice lists the Tesseract language codes to load.
 * English is in every choice because most cards also have English (email, website, company).
 * Auto defaults to English; choose one Indic script explicitly to avoid mixed-script OCR.
 * The language files download the first time a language is used, then the browser keeps them.
 */

const LANGUAGE_OPTIONS = [
  { key: "auto", label: "Auto – English (choose language)", codes: ["eng"] },
  { key: "eng", label: "English", codes: ["eng"] },
  { key: "hin", label: "हिन्दी + English", codes: ["hin", "eng"] },
  { key: "guj", label: "ગુજરાતી + English", codes: ["guj", "eng"] },
  { key: "mar", label: "मराठी + English", codes: ["mar", "eng"] },
  { key: "ben", label: "বাংলা + English", codes: ["ben", "eng"] },
  { key: "pan", label: "ਪੰਜਾਬੀ + English", codes: ["pan", "eng"] },
  { key: "tam", label: "தமிழ் + English", codes: ["tam", "eng"] },
  { key: "tel", label: "తెలుగు + English", codes: ["tel", "eng"] },
  { key: "kan", label: "ಕನ್ನಡ + English", codes: ["kan", "eng"] },
  { key: "mal", label: "മലയാളം + English", codes: ["mal", "eng"] },
  { key: "ori", label: "ଓଡ଼ିଆ + English", codes: ["ori", "eng"] },
];


const LANG_STORAGE_KEY = "cardsnap:lang";

/**
 * Makes three cleaned-up copies of the photo so at least one reads well,
 * whatever the card design: [normal, adaptive, inverted].
 *   normal   - grey, contrast stretched
 *   adaptive - black/white threshold that copes with uneven lighting
 *   inverted - for light text on dark shapes
 */
async function prepareVariants(file: File): Promise<Blob[]> {
  const bitmap = await createImageBitmap(file);
  const longest = Math.max(bitmap.width, bitmap.height);
  // Small uploads (screenshots, compressed images) need more enlarging than camera photos
  const scale = Math.min(4, Math.max(1, 3200 / longest));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    return [file, file, file];
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const total = w * h;
  const source = ctx.getImageData(0, 0, w, h).data;
  const grey = new Uint8ClampedArray(total);
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const value = Math.round(0.299 * source[p] + 0.587 * source[p + 1] + 0.114 * source[p + 2]);
    grey[i] = value;
    hist[value]++;
  }

  // Percentile contrast stretch limits the effect of bright glare and deep shadows.
  let lo = 0, hi = 255, cumulative = 0;
  for (; lo < 255; lo++) { cumulative += hist[lo]; if (cumulative >= total * 0.02) break; }
  cumulative = 0;
  for (; hi > 0; hi--) { cumulative += hist[hi]; if (cumulative >= total * 0.02) break; }
  const range = Math.max(1, hi - lo);
  const contrast = new Uint8ClampedArray(total);
  for (let i = 0; i < total; i++) contrast[i] = Math.max(0, Math.min(255, ((grey[i] - lo) * 255) / range));

  // Adaptive threshold compensates for uneven lighting across a card.
  const stride = w + 1;
  const integral = new Float64Array(stride * (h + 1));
  for (let y = 0; y < h; y++) {
    let rowSum = 0;
    for (let x = 0; x < w; x++) {
      rowSum += contrast[y * w + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + rowSum;
    }
  }
  const radius = Math.max(12, Math.round(Math.max(w, h) / 45));
  const adaptive = new Uint8ClampedArray(total);
  const inverted = new Uint8ClampedArray(total);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1);
      const sum = integral[y1 * stride + x1] - integral[y0 * stride + x1] -
        integral[y1 * stride + x0] + integral[y0 * stride + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      const index = y * w + x;
      adaptive[index] = contrast[index] > mean - 9 ? 255 : 0;
      inverted[index] = 255 - contrast[index];
    }
  }

  const toBlob = async (pixels: Uint8ClampedArray): Promise<Blob> => {
    const output = ctx.createImageData(w, h);
    for (let i = 0; i < total; i++) {
      const p = i * 4;
      output.data[p] = output.data[p + 1] = output.data[p + 2] = pixels[i];
      output.data[p + 3] = 255;
    }
    ctx.putImageData(output, 0, 0);
    return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? file), "image/png"));
  };
  return [await toBlob(contrast), await toBlob(adaptive), await toBlob(inverted)];
}

/**
 * Create enlarged, high-contrast crops from the left/central logo area.
 * Company logos are often much larger than the contact details and may be
 * arranged on several lines. Reading this area separately prevents tiny
 * address/phone text from dominating the company-name result.
 */
async function prepareLogoVariants(file: File): Promise<Blob[]> {
  const bitmap = await createImageBitmap(file);
  try {
    const cropWidth = Math.round(bitmap.width * 0.72);
    const cropHeight = Math.round(bitmap.height * 0.92);
    const scale = Math.min(4, Math.max(2, 2200 / Math.max(cropWidth, cropHeight)));
    const width = Math.round(cropWidth * scale);
    const height = Math.round(cropHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return [file];

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, cropWidth, cropHeight, 0, 0, width, height);

    const image = ctx.getImageData(0, 0, width, height);
    const data = image.data;
    let min = 255;
    let max = 0;
    const grey = new Uint8ClampedArray(width * height);
    for (let i = 0; i < grey.length; i++) {
      const p = i * 4;
      const value = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      grey[i] = value;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    const range = Math.max(1, max - min);
    const normal = ctx.createImageData(width, height);
    const inverted = ctx.createImageData(width, height);
    for (let i = 0; i < grey.length; i++) {
      const value = Math.max(0, Math.min(255, ((grey[i] - min) * 255) / range));
      const p = i * 4;
      normal.data[p] = normal.data[p + 1] = normal.data[p + 2] = value;
      normal.data[p + 3] = 255;
      const reverse = 255 - value;
      inverted.data[p] = inverted.data[p + 1] = inverted.data[p + 2] = reverse;
      inverted.data[p + 3] = 255;
    }

    const toBlob = (pixels: ImageData) => new Promise<Blob>((resolve) => {
      ctx.putImageData(pixels, 0, 0);
      canvas.toBlob((blob) => resolve(blob ?? file), "image/png");
    });
    return [await toBlob(normal), await toBlob(inverted)];
  } finally {
    bitmap.close();
  }
}

/** Extract a plausible multi-line English brand from a dedicated logo crop. */
function extractLogoCompany(rawText: string): string {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => clean(line).replace(/[^A-Za-z&.'’\- ]/g, " ").replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= 2);

  const excluded = (line: string) =>
    TITLE_WORDS.test(line) ||
    TITLE_ENGG_RE.test(line) ||
    TAGLINE_RE.test(line.trim()) ||
    ADDRESS_STRUCTURE_RE.test(line) ||
    /\b(jewellery|jewelry|boutique|a jewellery|a jewelry|collection|since|established|address|phone|mobile|email|www)\b/i.test(line) ||
    PLACEHOLDER_RE.test(line) ||
    looksGarbled(line);

  const candidates: { value: string; score: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (excluded(lines[i])) continue;
    const first = lines[i].split(/\s+/);
    if (first.length >= 2) {
      const value = lines[i];
      const letters = (value.match(/[A-Za-z]/g) || []).length;
      if (letters >= 7 && !/\d/.test(value)) {
        candidates.push({ value, score: letters + (COMPANY_WORDS.test(value) ? 8 : 0) });
      }
    }

    const parts: string[] = [];
    for (let j = i; j < Math.min(lines.length, i + 4); j++) {
      const line = lines[j];
      if (excluded(line) || !/^[A-Za-z][A-Za-z&.'’\-]{1,24}$/.test(line)) break;
      parts.push(line);
      if (parts.length >= 2) {
        const value = parts.join(" ");
        const words = value.split(/\s+/);
        const letters = (value.match(/[A-Za-z]/g) || []).length;
        if (letters >= 7 && words.length <= 4 && !/\d/.test(value)) {
          candidates.push({
            value,
            score: letters + parts.length * 5 + (/\b(and|&)\b/i.test(value) ? 4 : 0) +
              (COMPANY_WORDS.test(value) ? 8 : 0),
          });
        }
      }
    }
  }

  return candidates.sort((a, b) => b.score - a.score)[0]?.value ?? "";
}

function ScanScreen({ onDone, onCancel }: ScanProps) {
  const [step, setStep] = useState<Step>("pick");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [form, setForm] = useState<ParsedCard>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [rawText, setRawText] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [lang, setLang] = useState<string>(() => {
    try {
      return localStorage.getItem(LANG_STORAGE_KEY) || "auto";
    } catch {
      return "auto";
    }
  });

  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  // Free the preview URL when it changes or on unmount
  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  function changeLang(value: string) {
    setLang(value);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, value);
    } catch {
      /* storage blocked: the choice just won't be remembered */
    }
  }

    async function handleFile(original: File | undefined) {
    if (!original) return;
    setError(null);
    setRawText("");
    setProgress(0);
    setStep("reading");

    const file = await cropCard(original);
    setImageUrl(URL.createObjectURL(file));

    try {
      const chosen = LANGUAGE_OPTIONS.find((o) => o.key === lang) ?? LANGUAGE_OPTIONS[0];
      const primary = chosen.codes[0];
      // The English logo crop only makes sense for English cards; on Gujarati/Hindi
      // logos it reads garbage and used to overwrite the company name.
      const runLogo = primary === "eng";

      const [normal, adaptive, inverted] = await prepareVariants(file);
      const logoVariants = runLogo ? await prepareLogoVariants(file) : [];
      const imagePasses: [Blob | File, PSM][] = [
        [normal, PSM.AUTO],
        [adaptive, PSM.AUTO],
        [normal, PSM.SPARSE_TEXT],
        [inverted, PSM.AUTO],
        [file, PSM.AUTO],
      ];
      const fullPassCount = chosen.codes.length * imagePasses.length;
      const totalPasses = fullPassCount + logoVariants.length;
      let completedPasses = 0;
      const results: { parsed: ParsedCard; confidence: number; lang: string }[] = [];
      const rawReads: string[] = [];

      for (const languageCode of chosen.codes) {
        const worker = await createWorker(languageCode, 1, {
          logger: (message) => {
            if (message.status === "recognizing text") {
              setProgress(Math.min(99, Math.round(((completedPasses + message.progress) / totalPasses) * 100)));
            }
          },
        });
        try {
          for (const [image, mode] of imagePasses) {
            await worker.setParameters({
              tessedit_pageseg_mode: mode,
              preserve_interword_spaces: "1",
            });
            const { data } = await worker.recognize(image);
            const parsed = parseCard(data.text);
            const confidence = Number.isFinite(data.confidence) ? data.confidence : 0;
            results.push({ parsed, confidence, lang: languageCode });
            rawReads.push(`[${languageCode} full card, ${Math.round(confidence)}%]\n${data.text}`);
            completedPasses++;
          }
        } finally {
          await worker.terminate();
        }
      }

      // Separate English OCR on the enlarged logo crop affects only Company.
      let logoCompany = "";
      if (logoVariants.length > 0) {
        const logoWorker = await createWorker("eng", 1, {
          logger: (message) => {
            if (message.status === "recognizing text") {
              setProgress(Math.min(99, Math.round(((completedPasses + message.progress) / totalPasses) * 100)));
            }
          },
        });
        try {
          for (const logoImage of logoVariants) {
            await logoWorker.setParameters({
              tessedit_pageseg_mode: PSM.SPARSE_TEXT,
              preserve_interword_spaces: "1",
            });
            const { data } = await logoWorker.recognize(logoImage);
            const logoConfidence = Number.isFinite(data.confidence) ? data.confidence : 0;
            rawReads.push(`[English logo crop, ${Math.round(logoConfidence)}%]\n${data.text}`);
            const candidate = extractLogoCompany(data.text);
            if (
              candidate &&
              logoConfidence >= 50 &&
              fieldQuality("company", candidate) > fieldQuality("company", logoCompany)
            ) {
              logoCompany = candidate;
            }
            completedPasses++;
          }
        } finally {
          await logoWorker.terminate();
        }
      }

      const merged = mergeParsed(results, primary);
      // the logo crop often contains the whole card: never let the person's name become the company
      const letters = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
      const logoIsName =
        letters(logoCompany) !== "" &&
        (letters(logoCompany) === letters(merged.name) || letters(merged.name).includes(letters(logoCompany)));
      if (
        logoCompany &&
        !logoIsName &&
        fieldQuality("company", logoCompany) >= fieldQuality("company", merged.company)
      ) {
        merged.company = logoCompany;
      }

      actions.recordScan().catch((historyError) => {
        console.error("Scan completed, but history could not be saved:", historyError);
      });
      setRawText(rawReads.join("\n\n").trim());
      setForm(merged);
      setProgress(100);
    } catch (scanError) {
      console.error("OCR scan failed:", scanError);
      setError("We couldn't read that image. You can type the details in manually.");
      setForm(EMPTY_FORM);
    }
    setStep("review");
  }

  function reset() {
    setImageUrl(null);
    setForm(EMPTY_FORM);
    setError(null);
    setRawText("");
    setTouched(false);
    setStep("pick");
  }

  async function save() {
    setTouched(true);
    if (!form.name.trim()) return;
    setError(null);
    try {
      await actions.addContact({
        name: form.name.trim(),
        designation: form.designation.trim(),
        company: form.company.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        photo: imageUrl ? await shrinkPhoto(imageUrl) : "",
      });
      onDone?.();
    } catch (err) {
      console.error("Could not save contact:", err);
      setError("We couldn't save this contact to the database. Please check your connection and try again.");
    }
  }

  const set = (k: keyof ParsedCard) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  // Phones: use the built-in camera app. Computers: live webcam view.
  const openCamera = () => {
    const isPhone = window.matchMedia("(pointer: coarse)").matches;
    if (isPhone) cameraRef.current?.click();
    else setCameraOpen(true);
  };

  return (
    <div className="sc-page">
      <style>{scanStyles}</style>

      <div className="sc-container">
        <header className="sc-header">
          <button
            className="sc-back"
            onClick={step === "pick" ? onCancel : reset}
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="sc-title">
              {step === "pick" && "Add a business card"}
              {step === "reading" && "Reading card…"}
              {step === "review" && "Review details"}
            </h1>
            <p className="sc-sub">
              {step === "pick" && "Take a photo or upload an image of the card"}
              {step === "reading" && "Reading the selected languages separately for a cleaner result"}
              {step === "review" && "Check what we found and fix anything that's off"}
            </p>
          </div>
        </header>

        {/* Step 1: pick */}
        {step === "pick" && (
          <>
            <label className="sc-lang">
              <span>Card language</span>
              <select value={lang} onChange={(e) => changeLang(e.target.value)}>
                {LANGUAGE_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
              <small>Choose the main language printed on the card. English is the default; selecting one script avoids mixing similar-looking letters. The first scan downloads language data once.</small>
            </label>

            <div className="sc-grid">
              <button className="sc-option sc-option-primary" onClick={openCamera}>
                <span className="sc-option-icon sc-option-icon-light">
                  <Camera size={26} />
                </span>
                <span className="sc-option-title">Take a picture</span>
                <span className="sc-option-desc">Use your camera to capture the card.</span>
              </button>

              <button className="sc-option" onClick={() => galleryRef.current?.click()}>
                <span className="sc-option-icon">
                  <Upload size={26} />
                </span>
                <span className="sc-option-title">Upload from gallery</span>
                <span className="sc-option-desc">Choose an existing image of a visiting card</span>
              </button>

              <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <input
                ref={galleryRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </div>
          </>
        )}

        {/* Step 2: reading */}
        {step === "reading" && (
          <div className="sc-card sc-reading">
            {imageUrl && <img src={imageUrl} alt="Card being scanned" className="sc-preview" />}
            <div className="sc-bar">
              <div className="sc-bar-fill" style={{ width: `${Math.max(progress, 4)}%` }} />
            </div>
            <p className="sc-progress">{progress}%</p>
          </div>
        )}

        {/* Step 3: review */}
        {step === "review" && (
          <div className="sc-review">
            {imageUrl && (
              <div className="sc-card sc-thumb-card">
                <img src={imageUrl} alt="Scanned card" className="sc-preview" />
                <button className="sc-retake" onClick={reset}>
                  <RotateCcw size={15} /> Retake
                </button>
              </div>
            )}

            <div className="sc-card sc-form">
              {error && (
                <div className="sc-alert">
                  <AlertCircle size={18} /> {error}
                </div>
              )}

              <Field label="Name" required invalid={touched && !form.name.trim()}>
                <AutoTextarea value={form.name} onChange={set("name")} placeholder="Full name" minRows={1} />
              </Field>
              <Field label="Designation">
                <AutoTextarea value={form.designation} onChange={set("designation")} placeholder="Job title" minRows={1} />
              </Field>
              <Field label="Company">
                <AutoTextarea value={form.company} onChange={set("company")} placeholder="Company name" minRows={2} />
              </Field>
              <Field label="Phone">
                <AutoTextarea value={form.phone} onChange={set("phone")} placeholder="+91 98765 43210" inputMode="tel" minRows={1} />
              </Field>
              <Field label="Email">
                <AutoTextarea value={form.email} onChange={set("email")} placeholder="name@company.com" inputMode="email" minRows={1} />
              </Field>
              <Field label="Address">
                <AutoTextarea value={form.address} onChange={set("address")} placeholder="Business address" minRows={4} />
              </Field>

              {rawText && (
                <details className="sc-raw">
                  <summary>What we read from the card</summary>
                  <pre>{rawText}</pre>
                  <p>
                    Missing something? Retake the photo in bright, even light, hold the phone straight above
                    the card, and fill the frame with it. If the card is in Hindi or Gujarati, pick that
                    language on the first screen for a more accurate read.
                  </p>
                </details>
              )}

              <div className="sc-actions">
                <button className="sc-btn sc-btn-ghost" onClick={reset}>
                  Scan another
                </button>
                <button className="sc-btn sc-btn-primary" onClick={save}>
                  <Check size={18} /> Save contact
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {cameraOpen && (
        <CameraCapture
          onClose={() => setCameraOpen(false)}
          onCapture={(f) => {
            setCameraOpen(false);
            handleFile(f);
          }}
        />
      )}
    </div>
  );
}

/** A text box that grows with its content, so a long address / company / email is always fully visible. */
function AutoTextarea({
  value,
  onChange,
  placeholder,
  minRows = 1,
  inputMode,
}: {
  value: string;
  onChange: (e: ChangeEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  minRows?: number;
  inputMode?: "text" | "tel" | "email";
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // resize to fit the text whenever it changes (and when the box first appears)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      rows={minRows}
      inputMode={inputMode}
      spellCheck={false}
      className="sc-autotext"
      // Enter would add a line break to a one-line field such as a name or email
      onKeyDown={(e) => {
        if (e.key === "Enter" && minRows === 1) e.preventDefault();
      }}
    />
  );
}

function Field({
  label,
  required,
  invalid,
  children,
}: {
  label: string;
  required?: boolean;
  invalid?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`sc-field ${invalid ? "sc-invalid" : ""}`}>
      <span className="sc-label">
        {label}
        {required && <span className="sc-req"> *</span>}
      </span>
      {children}
      {invalid && <span className="sc-error">{label} is required</span>}
    </label>
  );
}

const scanStyles = `
.sc-page{
  --brand:#064e3b; --brand-600:#047857; --brand-50:#ecfdf5; --brand-100:#d1fae5;
  --ink:#0f172a; --ink-2:#475569; --ink-3:#94a3b8; --line:#e5e7eb; --bg:#f6f7f9;
  min-height:100vh;background:var(--bg);color:var(--ink);padding-bottom:110px;box-sizing:border-box;
  font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
}
.sc-page *{box-sizing:border-box}
.sc-page button{font:inherit;cursor:pointer;border:0;background:none;color:inherit;text-align:left}
.sc-container{max-width:760px;margin:0 auto;padding:0 24px}

.sc-header{display:flex;align-items:center;gap:16px;padding:24px 0 28px}
.sc-back{width:42px;height:42px;border-radius:50%;background:#fff;border:1px solid var(--line)!important;display:grid;place-items:center;color:var(--ink-2);flex:none}
.sc-back:hover{background:var(--brand-50);color:var(--brand)}
.sc-title{margin:0;font-size:24px;font-weight:800;letter-spacing:-.02em}
.sc-sub{margin:4px 0 0;font-size:14px;color:var(--ink-2)}

.sc-card{background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 1px 2px rgba(15,23,42,.04)}

/* Language picker */
.sc-lang{display:flex;flex-direction:column;gap:8px;margin-bottom:20px}
.sc-lang span{font-size:13px;font-weight:600;color:var(--ink-2)}
.sc-lang select{width:100%;height:46px;padding:0 12px;border:1px solid var(--line);border-radius:10px;font:inherit;font-size:15px;color:var(--ink);background:#fff;outline:none}
.sc-lang select:focus{border-color:var(--brand-600);box-shadow:0 0 0 3px var(--brand-100)}
.sc-lang small{font-size:12px;color:var(--ink-3)}

/* Pick */
.sc-grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}

.sc-option {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 28px;
  min-height: 190px;
  border-radius: 16px;
  background: #ffffff;
  border: 2px solid #d1d5db !important;
  color: #0f172a !important;
  box-shadow: 0 2px 6px rgba(15,23,42,.05);
  transition: all .2s ease;
}

.sc-option:hover {
  transform: translateY(-2px);
  border-color: #047857 !important;
  box-shadow: 0 6px 18px rgba(15,23,42,.10);
}

.sc-option-primary {
  background: #ecfdf5;
  color: #064e3b !important;
  border: 2px solid #047857 !important;
}

.sc-option-primary .sc-option-title {
  color: #064e3b !important;
}

.sc-option-primary .sc-option-desc {
  color: #475569 !important;
}

.sc-option-icon-light {
  background: #d1fae5;
  color: #047857;
}


/* Reading */
.sc-reading{padding:24px;display:flex;flex-direction:column;align-items:center;gap:18px}
.sc-preview{width:100%;max-height:300px;object-fit:contain;border-radius:12px;background:#f1f5f9}
.sc-bar{width:100%;height:8px;border-radius:99px;background:#e2e8f0;overflow:hidden}
.sc-bar-fill{height:100%;background:var(--brand-600);border-radius:99px;transition:width .2s}
.sc-progress{margin:0;font-size:14px;font-weight:600;color:var(--ink-2)}

/* Review */
.sc-review{display:flex;flex-direction:column;gap:20px}
.sc-thumb-card{padding:16px;position:relative}
.sc-thumb-card .sc-preview{max-height:200px}
.sc-retake{position:absolute;top:26px;right:26px;display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:99px;background:rgba(255,255,255,.95);border:1px solid var(--line)!important;font-size:13px;font-weight:600}
.sc-form{padding:28px;display:flex;flex-direction:column;gap:20px}
.sc-row{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.sc-field{display:flex;flex-direction:column;gap:8px}
.sc-label{font-size:13px;font-weight:600;color:var(--ink-2)}
.sc-req{color:#dc2626}
.sc-field input{width:100%;height:46px;padding:0 14px;border:1px solid var(--line);border-radius:10px;font:inherit;font-size:15px;color:var(--ink);background:#fff;outline:none;transition:border-color .15s,box-shadow .15s}
.sc-field input:focus{border-color:var(--brand-600);box-shadow:0 0 0 3px var(--brand-100)}
.sc-field .sc-autotext{display:block;width:100%;min-height:46px;padding:12px 14px;border:1px solid var(--line);border-radius:10px;font:inherit;font-size:15px;line-height:1.45;color:var(--ink);background:#fff;outline:none;resize:vertical;overflow:hidden;transition:border-color .15s,box-shadow .15s}
.sc-field .sc-autotext:focus{border-color:var(--brand-600);box-shadow:0 0 0 3px var(--brand-100)}
.sc-invalid .sc-autotext{border-color:#dc2626}
.sc-invalid input{border-color:#dc2626}
.sc-error{font-size:12px;color:#dc2626}
.sc-alert{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:10px;background:#fef2f2;color:#b91c1c;font-size:14px}
.sc-actions{display:flex;justify-content:flex-end;gap:12px;margin-top:8px}
.sc-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 22px;border-radius:12px;font-weight:600;font-size:15px}
.sc-btn-primary{background:var(--brand);color:#fff}
.sc-btn-primary:hover{background:var(--brand-600)}
.sc-btn-ghost{background:#fff;border:1px solid var(--line)!important;color:var(--ink-2)}
.sc-btn-ghost:hover{background:#f8fafc}

.sc-raw{border:1px dashed var(--line);border-radius:12px;padding:12px 16px;background:#fafbfc;font-size:14px;color:var(--ink-2)}
.sc-raw summary{cursor:pointer;font-weight:600;color:var(--ink)}
.sc-raw pre{margin:12px 0 8px;white-space:pre-wrap;word-break:break-word;font:inherit;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;line-height:1.5;color:var(--ink)}
.sc-raw p{margin:8px 0 0;font-size:13px}

@media (max-width:640px){
  .sc-container{padding:0 16px}
  .sc-grid,.sc-row{grid-template-columns:1fr}
  .sc-option{min-height:0;padding:22px}
  .sc-form{padding:20px}
  .sc-actions{flex-direction:column-reverse}
  .sc-btn{width:100%}
}
`;

/* ================================================================
   4. DASHBOARD
   ================================================================ */

/* ---------- Types ---------- */

interface ActivityItem {
  id: string | number;
  title: string;
  description?: string;
  time?: string;
}

interface HomeProps {
  contacts?: Contact[];
  totalScans?: number;
  totalExports?: number;
  activity?: ActivityItem[];
  onTakePicture?: () => void;
  onUploadFromGallery?: () => void;
  onExportExcel?: () => void;
  onExportPdf?: () => void;
}

/* ---------- Component ---------- */
function HomeView({
  contacts = [],
  totalScans = 0,
  totalExports = 0,
  activity = [],
  onTakePicture,
  onUploadFromGallery,
  onExportExcel,
  onExportPdf,
}: HomeProps) {
  const previewRows = contacts.slice(0, 5);

  return (
    <div className="cs-page">
      <style>{homeStyles}</style>

      <div className="cs-container">
        {/* Hero (the top bar comes from Navbar in App.tsx) */}
        <section className="cs-hero">
          <h2 className="cs-hero-title">Your contacts, organized.</h2>
          <p className="cs-hero-sub">
            Scan visiting cards, review the details, and export them in seconds.
          </p>
        </section>

        {/* Stats */}
        <section className="cs-stats">
          <StatCard label="Total Contacts" value={contacts.length} icon={<Users size={20} />} />
          <StatCard label="Total Scans" value={totalScans} icon={<ScanLine size={20} />} />
          <StatCard label="Total Exports" value={totalExports} icon={<Download size={20} />} />
        </section>

        {/* Add card */}
        <section className="cs-section">
          <SectionHeader title="Add a business card" />
          <div className="cs-grid-2">
            <button className="cs-action" onClick={onTakePicture}>
              <span className="cs-action-icon">
                <Camera size={24} />
              </span>
              <span className="cs-action-text">
                <span className="cs-action-title">Take a picture</span>
                <span className="cs-action-desc">Capture a visiting card with your camera</span>
              </span>
              <ChevronRight size={20} className="cs-action-arrow" />
            </button>

            <button className="cs-action" onClick={onUploadFromGallery}>
              <span className="cs-action-icon">
                <Upload size={24} />
              </span>
              <span className="cs-action-text">
                <span className="cs-action-title">Upload from gallery</span>
                <span className="cs-action-desc">Choose an existing card image</span>
              </span>
              <ChevronRight size={20} className="cs-action-arrow" />
            </button>
          </div>
        </section>

        {/* Export */}
        <section className="cs-section">
          <SectionHeader title="Export contacts" />
          <div className="cs-grid-2">
            <button className="cs-export" onClick={onExportExcel}>
              <span className="cs-export-icon cs-green">
                <FileSpreadsheet size={22} />
              </span>
              <span className="cs-action-text">
                <span className="cs-export-title">Excel</span>
                <span className="cs-action-desc">Download as .xlsx</span>
              </span>
              <Download size={18} className="cs-muted" />
            </button>

            <button className="cs-export" onClick={onExportPdf}>
              <span className="cs-export-icon cs-red">
                <FileText size={22} />
              </span>
              <span className="cs-action-text">
                <span className="cs-export-title">PDF</span>
                <span className="cs-action-desc">Download as .pdf</span>
              </span>
              <Download size={18} className="cs-muted" />
            </button>
          </div>
        </section>

        {/* Preview table */}
        <section className="cs-section">
          <div className="cs-section-header">
            <h3 className="cs-section-title cs-with-icon">
              <span className="cs-sheet-icon">
                <FileSpreadsheet size={18} />
              </span>
              Excel preview
            </h3>
            <button className="cs-link cs-link-btn" onClick={onExportExcel}>
              <Download size={15} /> Download .xlsx
            </button>
          </div>
          <div className="cs-card cs-table-card">
            {previewRows.length === 0 ? (
              <EmptyState
                icon={<Inbox size={28} />}
                title="Your sheet is empty"
                text="Scan your first visiting card and the rows will appear here, ready to export."
              />
            ) : (
              <div className="cs-table-wrap">
                <table className="cs-table cs-sheet">
                  <thead>
                    <tr>
                      <th className="cs-rownum">#</th>
                      <th>Name</th>
                      <th>Designation</th>
                      <th>Company</th>
                      <th>Phone</th>
                      <th>Email</th>
                      <th>Address</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.map((c, i) => (
                      <tr key={c.id}>
                        <td className="cs-rownum">{i + 1}</td>
                        <td className="cs-strong">{c.name}</td>
                        <td>{c.designation || "—"}</td>
                        <td>{c.company || "—"}</td>
                        <td>{c.phone || "—"}</td>
                        <td>{c.email || "—"}</td>
                        <td>{c.address || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* Activity */}
        <section className="cs-section">
          <SectionHeader title="Recent activity" />
          <div className="cs-card">
            {activity.length === 0 ? (
              <EmptyState
                icon={<Clock size={28} />}
                title="No recent activity"
                text="Your scanning and export history will appear here."
              />
            ) : (
              <ul className="cs-activity">
                {activity.map((a) => (
                  <li key={a.id} className="cs-activity-item">
                    <span className="cs-activity-dot">
                      <Clock size={16} />
                    </span>
                    <span className="cs-action-text">
                      <span className="cs-export-title">{a.title}</span>
                      {a.description && <span className="cs-action-desc">{a.description}</span>}
                    </span>
                    {a.time && <span className="cs-time">{a.time}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ---------- Small pieces ---------- */
function StatCard({ label, value, icon }: { label: string; value: number; icon: ReactNode }) {
  return (
    <div className="cs-card cs-stat">
      <div className="cs-stat-top">
        <span className="cs-stat-label">{label}</span>
        <span className="cs-stat-icon">{icon}</span>
      </div>
      <span className="cs-stat-value">{value}</span>
    </div>
  );
}

function SectionHeader({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="cs-section-header">
      <h3 className="cs-section-title">{title}</h3>
      {actionLabel && (
        <button className="cs-link" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}

function EmptyState({
  icon,
  title,
  text,
}: {
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="cs-empty">
      <span className="cs-empty-icon">{icon}</span>
      <p className="cs-empty-title">{title}</p>
      <p className="cs-empty-text">{text}</p>
    </div>
  );
}

/* ---------- Styles (self-contained, no Tailwind needed) ---------- */
const homeStyles = `
.cs-page{
  --brand:#064e3b; --brand-600:#047857; --brand-50:#ecfdf5; --brand-100:#d1fae5;
  --ink:#0f172a; --ink-2:#475569; --ink-3:#94a3b8;
  --line:#e5e7eb; --bg:#f6f7f9; --card:#fff;
  min-height:100vh; background:var(--bg); color:var(--ink);
  font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  padding-bottom:110px; /* room for the bottom nav */
  box-sizing:border-box;
}
.cs-page *{box-sizing:border-box}
.cs-page button{font:inherit;cursor:pointer;border:0;background:none;color:inherit;text-align:left}
.cs-container{max-width:1120px;margin:0 auto;padding:0 32px}

/* Header */
.cs-header{display:flex;align-items:center;justify-content:space-between;padding:24px 0 8px}
.cs-brand{display:flex;align-items:center;gap:14px}
.cs-logo{width:44px;height:44px;border-radius:12px;background:var(--brand);color:#fff;display:grid;place-items:center}
.cs-brand-name{margin:0;font-size:20px;font-weight:700;letter-spacing:-.01em}
.cs-brand-tag{margin:2px 0 0;font-size:12px;color:var(--ink-3);letter-spacing:.04em}
.cs-icon-btn{width:42px;height:42px;border-radius:50%;background:var(--card);border:1px solid var(--line)!important;display:grid;place-items:center;color:var(--ink-2);transition:.15s}
.cs-icon-btn:hover{background:var(--brand-50);color:var(--brand)}

/* Hero */
.cs-hero{padding:28px 0 8px}
.cs-hero-title{margin:0;font-size:34px;line-height:1.15;font-weight:800;letter-spacing:-.02em}
.cs-hero-sub{margin:10px 0 0;font-size:16px;color:var(--ink-2);max-width:560px}

/* Cards */
.cs-card{background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:0 1px 2px rgba(15,23,42,.04)}

/* Stats */
.cs-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:28px}
.cs-stat{padding:20px 22px;display:flex;flex-direction:column;gap:14px}
.cs-stat-top{display:flex;align-items:center;justify-content:space-between}
.cs-stat-label{font-size:13px;font-weight:500;color:var(--ink-2)}
.cs-stat-icon{width:38px;height:38px;border-radius:10px;background:var(--brand-50);color:var(--brand-600);display:grid;place-items:center}
.cs-stat-value{font-size:34px;font-weight:700;line-height:1;letter-spacing:-.02em}

/* Sections */
.cs-section{margin-top:40px}
.cs-section-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}
.cs-section-title{margin:0;font-size:18px;font-weight:700;letter-spacing:-.01em}
.cs-link{font-size:14px;font-weight:600;color:var(--brand-600);padding:6px 10px;border-radius:8px}
.cs-link:hover{background:var(--brand-50)}
.cs-grid-2{display:grid;grid-template-columns:repeat(2,1fr);gap:20px}

/* Add-card actions */
.cs-action{display:flex;align-items:center;gap:18px;padding:28px;min-height:116px;border-radius:16px;background:var(--card);border:1px solid var(--line)!important;box-shadow:0 1px 2px rgba(15,23,42,.04);transition:transform .15s,box-shadow .15s,border-color .15s}
.cs-action:hover{transform:translateY(-2px);box-shadow:0 8px 24px rgba(15,23,42,.08);border-color:var(--brand-100)!important}
.cs-action-primary{background:linear-gradient(135deg,var(--brand) 0%,#0a6b52 100%);color:#fff;border-color:transparent!important}
.cs-action-primary .cs-action-desc{color:rgba(255,255,255,.75)}
.cs-action-icon{flex:none;width:56px;height:56px;border-radius:14px;background:var(--brand-50);color:var(--brand-600);display:grid;place-items:center}
.cs-action-icon-light{background:rgba(255,255,255,.16);color:#fff}
.cs-action-text{display:flex;flex-direction:column;gap:4px;flex:1;min-width:0}
.cs-action-title{font-size:17px;font-weight:700}
.cs-action-desc{font-size:14px;color:var(--ink-2)}
.cs-action-arrow{flex:none;opacity:.7}

/* Export */
.cs-export{display:flex;align-items:center;gap:16px;padding:18px 22px;border-radius:16px;background:var(--card);border:1px solid var(--line)!important;transition:.15s}
.cs-export:hover{border-color:var(--brand-100)!important;box-shadow:0 6px 18px rgba(15,23,42,.06)}
.cs-export-icon{flex:none;width:46px;height:46px;border-radius:12px;display:grid;place-items:center}
.cs-green{background:#ecfdf5;color:#059669}
.cs-red{background:#fef2f2;color:#dc2626}
.cs-export-title{font-size:15px;font-weight:600}
.cs-muted{color:var(--ink-3);flex:none}

/* Table */
.cs-table-card{overflow:hidden}
.cs-table-wrap{overflow-x:auto}
.cs-table{width:100%;border-collapse:collapse;font-size:14px}
.cs-table th{text-align:left;padding:14px 22px;font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;color:var(--ink-2);background:#f8fafc;border-bottom:1px solid var(--line)}
.cs-table td{padding:16px 22px;border-bottom:1px solid #f1f5f9;color:var(--ink-2)}
.cs-table tr:last-child td{border-bottom:0}
.cs-strong{color:var(--ink)!important;font-weight:600}

/* Excel-style sheet */
.cs-with-icon{display:flex;align-items:center;gap:10px}
.cs-sheet-icon{width:32px;height:32px;border-radius:8px;background:#ecfdf5;color:#059669;display:grid;place-items:center}
.cs-link-btn{display:inline-flex;align-items:center;gap:6px}
.cs-sheet th{background:#e8f5ee;color:#065f46;border-bottom:2px solid #a7d7bf;border-right:1px solid #d5eadd}
.cs-sheet td{border-right:1px solid #eef2f0}
.cs-sheet th:last-child,.cs-sheet td:last-child{border-right:0}
.cs-sheet tbody tr:nth-child(even) td{background:#fafcfb}
.cs-sheet tbody tr:hover td{background:var(--brand-50)}
.cs-rownum{width:48px;text-align:center!important;color:var(--ink-3)!important;font-size:12px;background:#f8fafc}
.cs-sheet th.cs-rownum{background:#d5eadd}

/* Activity */
.cs-activity{list-style:none;margin:0;padding:8px}
.cs-activity-item{display:flex;align-items:center;gap:14px;padding:14px}
.cs-activity-dot{flex:none;width:36px;height:36px;border-radius:50%;background:var(--brand-50);color:var(--brand-600);display:grid;place-items:center}
.cs-time{font-size:12px;color:var(--ink-3);flex:none}

/* Empty state */
.cs-empty{display:flex;flex-direction:column;align-items:center;text-align:center;padding:44px 24px}
.cs-empty-icon{width:56px;height:56px;border-radius:50%;background:#f1f5f9;color:var(--ink-3);display:grid;place-items:center;margin-bottom:14px}
.cs-empty-title{margin:0;font-size:16px;font-weight:600}
.cs-empty-text{margin:6px 0 0;font-size:14px;color:var(--ink-2);max-width:340px}

/* Responsive */
@media (max-width:900px){
  .cs-container{padding:0 20px}
  .cs-hero-title{font-size:28px}
  .cs-stats{grid-template-columns:1fr;gap:14px}
  .cs-grid-2{grid-template-columns:1fr;gap:14px}
  .cs-action{padding:22px}
  .cs-section{margin-top:32px}
}
`;

/* ================================================================
   Default export: switches between dashboard and scan screen
   ================================================================ */

// Shared with other pages (e.g. Contacts.tsx) so they read the same saved data
export { useCardSnap, actions };
export type { Contact };

const COLUMNS = ["Name", "Designation", "Company", "Phone", "Email", "Address"];

const toRows = (list: Contact[]) =>
  list.map((c) => [
    c.name,
    c.designation ?? "",
    c.company ?? "",
    c.phone ?? "",
    c.email ?? "",
    c.address ?? "",
  ]);

const stamp = () => new Date().toISOString().slice(0, 10);

/** Downloads a file in the browser without depending on any library's own save helper. */
function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Builds an .xlsx file and downloads it. The library loads only when you click Export. */
async function downloadExcel(list: Contact[]) {
  const XLSX = await import("xlsx");
  const rows = toRows(list);
  const ws = XLSX.utils.aoa_to_sheet([COLUMNS, ...rows]);
  ws["!cols"] = COLUMNS.map((name, i) => ({
    wch: Math.min(40, Math.max(name.length + 2, ...rows.map((r) => r[i].length + 2))),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Contacts");
  const bytes = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  saveBlob(
    new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `CardSnap-Contacts-${stamp()}.xlsx`
  );
}

/** Builds a PDF table and downloads it. */
async function downloadPdf(list: Contact[]) {
  const { jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });

  doc.setFontSize(18);
  doc.setTextColor(6, 78, 59);
  doc.text("CardSnap Contacts", 40, 48);
  doc.setFontSize(10);
  doc.setTextColor(100);
  doc.text(`${list.length} contact${list.length === 1 ? "" : "s"} · ${new Date().toLocaleDateString()}`, 40, 66);

  autoTable(doc, {
    startY: 84,
    head: [COLUMNS],
    body: toRows(list),
    styles: { fontSize: 10, cellPadding: 6 },
    headStyles: { fillColor: [6, 78, 59] },
    alternateRowStyles: { fillColor: [246, 250, 248] },
    margin: { left: 40, right: 40 },
  });

  saveBlob(doc.output("blob"), `CardSnap-Contacts-${stamp()}.pdf`);
}

export default function Home() {
  const [screen, setScreen] = useState<"home" | "scan">("home");
  const [notice, setNotice] = useState("");
  const { contacts, totalScans, totalExports, activity } = useCardSnap();

  // Ask the browser to keep the saved contacts instead of clearing them when space is low
  useEffect(() => {
    navigator.storage?.persist?.();
  }, []);

  const toast = (message: string, ms = 3000) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), ms);
  };

  const runExport = async (kind: "Excel" | "PDF") => {
    if (contacts.length === 0) {
      toast("Nothing to export yet. Scan a card first.");
      return;
    }
    try {
      await (kind === "Excel" ? downloadExcel(contacts) : downloadPdf(contacts));
      await actions.recordExport(kind);
      toast(`${kind} file downloaded`);
    } catch (err) {
      console.error(`${kind} export failed:`, err);
      const reason = err instanceof Error ? err.message : String(err);
      toast(`Couldn't create the ${kind} file: ${reason.slice(0, 140)}`, 10000);
    }
  };

  if (screen === "scan") {
    return <ScanScreen onDone={() => setScreen("home")} onCancel={() => setScreen("home")} />;
  }

  return (
    <>
      <HomeView
        contacts={contacts}
        totalScans={totalScans}
        totalExports={totalExports}
        activity={activity}
        onTakePicture={() => setScreen("scan")}
        onUploadFromGallery={() => setScreen("scan")}
        onExportExcel={() => runExport("Excel")}
        onExportPdf={() => runExport("PDF")}
      />
      {notice && (
        <div
          role="status"
          style={{
            position: "fixed",
            left: "50%",
            bottom: 96,
            transform: "translateX(-50%)",
            background: "#0f172a",
            color: "#fff",
            padding: "12px 20px",
            borderRadius: 12,
            fontSize: 14,
            fontWeight: 500,
            boxShadow: "0 8px 24px rgba(15,23,42,.25)",
            zIndex: 50,
          }}
        >
          {notice}
        </div>
      )}
    </>
  );
}
