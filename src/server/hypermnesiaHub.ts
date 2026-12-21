import crypto from 'crypto';
import type { WebSocket } from 'ws';

export type HypermnesiaMode = 'free_peek' | 'scroll_force' | 'hybrid';
export type HypermnesiaTheme = 'auto' | 'ios' | 'android' | 'samsung';
export type HypermnesiaVibration = 'strong' | 'subtle' | 'off';

export interface HypermnesiaContact {
  id: string;
  name: string;
  phone: string;
  email: string;
  birthday: string;
  city: string;
  company: string;
  note: string;
  avatarColor: string;
}

export interface HypermnesiaConfig {
  mode: HypermnesiaMode;
  theme: HypermnesiaTheme;
  forceContactId: string;
  forceTriggerTap: 1 | 2 | 3;
  peekVibration: HypermnesiaVibration;
  autoScrollTopOnSearch: boolean;
}

export interface HypermnesiaSelectionEvent {
  eventId: string;
  contact: HypermnesiaContact;
  wasForced: boolean;
  tappedName?: string;
  searchQuery: string;
  tapCount: number;
  selectedAt: number;
}

export interface HypermnesiaPublicState {
  config: HypermnesiaConfig;
  contacts: HypermnesiaContact[];
  contactsCount: number;
  routineLocked: boolean;
  peekCount: number;
  spectatorCount: number;
  liveSearchQuery: string;
  tapCount: number;
  lastSelection: HypermnesiaSelectionEvent | null;
}

const AVATAR_PALETTE = [
  '#2563EB',
  '#0D9488',
  '#D97706',
  '#DC2626',
  '#4F46E5',
  '#059669',
  '#9333EA',
  '#EA580C',
  '#0284C7',
  '#475569',
  '#BE185D',
  '#65A30D',
];

function makeColor(idx: number): string {
  return AVATAR_PALETTE[idx % AVATAR_PALETTE.length];
}

export const DEFAULT_HYPERMNESIA_CONTACTS: HypermnesiaContact[] = [
  { id: 'c01', name: 'Aarav Sharma', phone: '+91 98201 44512', email: 'aarav.sharma@gmail.com', birthday: '14 Mar 1994', city: 'Mumbai', company: 'HDFC Bank', note: 'College cricket captain, flat 402 Andheri West', avatarColor: makeColor(0) },
  { id: 'c02', name: 'Aditi Verma', phone: '+91 98114 77290', email: 'aditi.verma@outlook.com', birthday: '22 Jul 1996', city: 'New Delhi', company: 'Zomato', note: 'Met at Jaipur Literature Fest, prefers coffee', avatarColor: makeColor(1) },
  { id: 'c03', name: 'Akash Mehta', phone: '+91 98982 31045', email: 'akash.m@mehtagroup.in', birthday: '09 Nov 1991', city: 'Ahmedabad', company: 'Mehta Textiles', note: 'Supplier contact, calls on Tuesdays', avatarColor: makeColor(2) },
  { id: 'c04', name: 'Ananya Iyer', phone: '+91 94440 88123', email: 'ananya.iyer@gmail.com', birthday: '03 Jan 1997', city: 'Chennai', company: 'TCS Digital', note: 'Sister’s friend, violin player', avatarColor: makeColor(3) },
  { id: 'c05', name: 'Arjun Malhotra', phone: '+91 98103 65908', email: 'arjun.malhotra@icloud.com', birthday: '18 Aug 1990', city: 'Gurugram', company: 'Deloitte India', note: 'Gym buddy, drives white Creta', avatarColor: makeColor(4) },
  { id: 'c06', name: 'Bhavna Kapoor', phone: '+91 97654 20981', email: 'bhavna.k@yahoo.com', birthday: '27 Feb 1995', city: 'Pune', company: 'Infosys', note: 'Wedding photographer referral', avatarColor: makeColor(5) },
  { id: 'c07', name: 'Chetan Joshi', phone: '+91 98251 90432', email: 'chetan.joshi@gmail.com', birthday: '11 May 1989', city: 'Surat', company: 'Diamond Works', note: 'Uncle’s neighbor near Athwa Gate', avatarColor: makeColor(6) },
  { id: 'c08', name: 'Deepak Nair', phone: '+91 98470 55109', email: 'deepak.nair@keralatech.in', birthday: '06 Oct 1993', city: 'Kochi', company: 'IBS Software', note: 'Backwaters trip organizer', avatarColor: makeColor(7) },
  { id: 'c09', name: 'Divya Kulkarni', phone: '+91 99001 38472', email: 'divya.kulkarni@gmail.com', birthday: '29 Dec 1996', city: 'Bengaluru', company: 'Swiggy', note: 'Product designer, Indiranagar 12th Main', avatarColor: makeColor(8) },
  { id: 'c10', name: 'Dr. Ramesh Gupta', phone: '+91 98110 11234', email: 'dr.ramesh@cityclinic.in', birthday: '15 Apr 1975', city: 'Noida', company: 'Max Hospital', note: 'Family dentist, evening slot 6 PM', avatarColor: makeColor(9) },
  { id: 'c11', name: 'Esha Bansal', phone: '+91 98712 49031', email: 'esha.bansal@gmail.com', birthday: '08 Jun 1998', city: 'Chandigarh', company: 'Freelance UI', note: 'School reunion coordinator', avatarColor: makeColor(10) },
  { id: 'c12', name: 'Farhan Siddiqui', phone: '+91 98331 72654', email: 'farhan.s@gmail.com', birthday: '19 Sep 1992', city: 'Hyderabad', company: 'Microsoft', note: 'Biryani spot recommendation near Jubilee Hills', avatarColor: makeColor(11) },
  { id: 'c13', name: 'Gaurav Khanna', phone: '+91 98150 61239', email: 'gaurav.khanna@yahoo.in', birthday: '04 Jul 1990', city: 'Ludhiana', company: 'Khanna Motors', note: 'Car service advisor, remembers VIN', avatarColor: makeColor(0) },
  { id: 'c14', name: 'Harshvardhan Rao', phone: '+91 98490 23987', email: 'harsh.rao@gmail.com', birthday: '25 Nov 1988', city: 'Visakhapatnam', company: 'Maritime Logistics', note: 'Shipping dock contact', avatarColor: makeColor(1) },
  { id: 'c15', name: 'Isha Chatterjee', phone: '+91 98300 41782', email: 'isha.c@gmail.com', birthday: '12 Jan 1995', city: 'Kolkata', company: 'ITC Limited', note: 'Book club lead, Park Street', avatarColor: makeColor(2) },
  { id: 'c16', name: 'Jatin Arora', phone: '+91 98991 84320', email: 'jatin.arora@outlook.com', birthday: '30 Mar 1993', city: 'Delhi', company: 'Paytm', note: 'Bought camera lens from him', avatarColor: makeColor(3) },
  { id: 'c17', name: 'Kabir Bedi Jr.', phone: '+91 98204 51092', email: 'kabir.b@studio.in', birthday: '16 May 1994', city: 'Mumbai', company: 'Prism Studios', note: 'Sound engineer, Bandra West', avatarColor: makeColor(4) },
  { id: 'c18', name: 'Karan Singhania', phone: '+91 98119 30456', email: 'karan.s@gmail.com', birthday: '21 Aug 1991', city: 'Jaipur', company: 'Heritage Hotels', note: 'Room discount code KARA15', avatarColor: makeColor(5) },
  { id: 'c19', name: 'Kavya Menon', phone: '+91 97450 67213', email: 'kavya.menon@gmail.com', birthday: '07 Feb 1997', city: 'Thiruvananthapuram', company: 'Ernst & Young', note: 'Classical dancer, yoga group', avatarColor: makeColor(6) },
  { id: 'c20', name: 'Kunal Deshmukh', phone: '+91 98220 91834', email: 'kunal.d@gmail.com', birthday: '13 Oct 1992', city: 'Nagpur', company: 'Orange City Arch', note: 'Architect for office renovation', avatarColor: makeColor(7) },
  { id: 'c21', name: 'Lakshmi Subramanian', phone: '+91 98401 12890', email: 'lakshmi.s@icloud.com', birthday: '28 Apr 1986', city: 'Coimbatore', company: 'Textile Exports', note: 'Calls before Diwali every year', avatarColor: makeColor(8) },
  { id: 'c22', name: 'Manish Tiwari', phone: '+91 94150 76432', email: 'manish.tiwari@gmail.com', birthday: '02 Dec 1993', city: 'Lucknow', company: 'State Bank', note: 'Home loan branch officer', avatarColor: makeColor(9) },
  { id: 'c23', name: 'Meera Rajput', phone: '+91 98290 45123', email: 'meera.rajput@gmail.com', birthday: '17 Jun 1996', city: 'Udaipur', company: 'Lakeview Events', note: 'Event planner for corporate shows', avatarColor: makeColor(10) },
  { id: 'c24', name: 'Mohit Agarwal', phone: '+91 99100 58234', email: 'mohit.agarwal@gmail.com', birthday: '24 Sep 1990', city: 'Agra', company: 'Agarwal Sweets', note: 'Box delivery before 10 AM', avatarColor: makeColor(11) },
  { id: 'c25', name: 'Neha Sharma', phone: '+91 98180 39012', email: 'neha.sharma@hotmail.com', birthday: '10 Nov 1994', city: 'Faridabad', company: 'Nykaa', note: 'Birthday dinner reservation every Nov', avatarColor: makeColor(0) },
  { id: 'c26', name: 'Nikhil Patwardhan', phone: '+91 98501 64789', email: 'nikhil.p@gmail.com', birthday: '05 Jan 1991', city: 'Pune', company: 'Persistent Sys', note: 'Cycling club leader, Saturday 6 AM', avatarColor: makeColor(1) },
  { id: 'c27', name: 'Nisha Chawla', phone: '+91 98765 11209', email: 'nisha.chawla@gmail.com', birthday: '19 Mar 1998', city: 'Amritsar', company: 'Studio Nisha', note: 'Interior designer, minimalist palette', avatarColor: makeColor(2) },
  { id: 'c28', name: 'Omkar Gokhale', phone: '+91 98230 82910', email: 'omkar.g@gmail.com', birthday: '26 Jul 1989', city: 'Nashik', company: 'Sula Vineyards', note: 'Weekend trip contact', avatarColor: makeColor(3) },
  { id: 'c29', name: 'Pallavi Jain', phone: '+91 98260 44312', email: 'pallavi.jain@gmail.com', birthday: '14 Feb 1995', city: 'Indore', company: 'Jain Advisory', note: 'Tax filing reminder in March', avatarColor: makeColor(4) },
  { id: 'c30', name: 'Pranav Sethi', phone: '+91 98107 52891', email: 'pranav.sethi@outlook.com', birthday: '01 Aug 1993', city: 'New Delhi', company: 'Razorpay', note: 'Startup meetup, Connaught Place', avatarColor: makeColor(5) },
  { id: 'c31', name: 'Priya Nambiar', phone: '+91 98452 70934', email: 'priya.nambiar@gmail.com', birthday: '23 May 1996', city: 'Bengaluru', company: 'Flipkart', note: 'UX researcher, Whitefield office', avatarColor: makeColor(6) },
  { id: 'c32', name: 'Rahul Choudhary', phone: '+91 98140 93211', email: 'rahul.ch@gmail.com', birthday: '09 Apr 1990', city: 'Jodhpur', company: 'Blue City Tours', note: 'Airport pickup driver reliable', avatarColor: makeColor(7) },
  { id: 'c33', name: 'Riya Sengupta', phone: '+91 98310 66543', email: 'riya.sengupta@gmail.com', birthday: '17 Oct 1997', city: 'Kolkata', company: 'Wipro', note: 'Piano teacher on weekends', avatarColor: makeColor(8) },
  { id: 'c34', name: 'Rohan Kulkarni', phone: '+91 98902 15432', email: 'rohan.k@gmail.com', birthday: '31 Dec 1992', city: 'Thane', company: 'Axis Bank', note: 'Forex card renewal desk', avatarColor: makeColor(9) },
  { id: 'c35', name: 'Rohit Kapoor', phone: '+91 98111 40876', email: 'rohit.kapoor@icloud.com', birthday: '12 Jun 1987', city: 'Chandigarh', company: 'Kapoor Jewellers', note: 'Sector 17 showroom', avatarColor: makeColor(10) },
  { id: 'c36', name: 'Saanvi Reddy', phone: '+91 98480 31904', email: 'saanvi.reddy@gmail.com', birthday: '20 Nov 1999', city: 'Hyderabad', company: 'Amazon India', note: 'Software dev, Gachibowli', avatarColor: makeColor(11) },
  { id: 'c37', name: 'Sahil Bhatt', phone: '+91 98980 27461', email: 'sahil.bhatt@gmail.com', birthday: '04 Sep 1994', city: 'Vadodara', company: 'L&T Energy', note: 'Goa marathon running partner', avatarColor: makeColor(0) },
  { id: 'c38', name: 'Sameer Khan', phone: '+91 98211 98345', email: 'sameer.khan@gmail.com', birthday: '15 Jan 1991', city: 'Mumbai', company: 'BookMyShow', note: 'Backstage pass contact', avatarColor: makeColor(1) },
  { id: 'c39', name: 'Sanjana Das', phone: '+91 94370 50219', email: 'sanjana.das@gmail.com', birthday: '29 Mar 1995', city: 'Bhubaneswar', company: 'Tech Mahindra', note: 'Adopted a golden retriever named Bruno', avatarColor: makeColor(2) },
  { id: 'c40', name: 'Saurabh Mishra', phone: '+91 94120 68314', email: 'saurabh.m@gmail.com', birthday: '11 Jul 1992', city: 'Kanpur', company: 'IIT Alumni', note: 'Mentors robotics club', avatarColor: makeColor(3) },
  { id: 'c41', name: 'Shruti Hegde', phone: '+91 98455 77321', email: 'shruti.hegde@gmail.com', birthday: '06 May 1996', city: 'Mangaluru', company: 'Bosch India', note: 'Trekking buddy, Kodachadri plan', avatarColor: makeColor(4) },
  { id: 'c42', name: 'Siddharth Rao', phone: '+91 99801 43678', email: 'siddharth.rao@outlook.com', birthday: '22 Oct 1990', city: 'Bengaluru', company: 'CRED', note: 'Loves pour-over coffee, Koramangala', avatarColor: makeColor(5) },
  { id: 'c43', name: 'Simran Kaur', phone: '+91 98720 19843', email: 'simran.kaur@gmail.com', birthday: '18 Feb 1997', city: 'Jalandhar', company: 'Fashion Label', note: 'Custom suit tailor reference', avatarColor: makeColor(6) },
  { id: 'c44', name: 'Sneha Patel', phone: '+91 98240 55678', email: 'sneha.patel@gmail.com', birthday: '07 Aug 1994', city: 'Rajkot', company: 'Patel Pharma', note: 'Sister’s pharmacy order desk', avatarColor: makeColor(7) },
  { id: 'c45', name: 'Suresh Menon', phone: '+91 98460 33190', email: 'suresh.menon@gmail.com', birthday: '25 Dec 1984', city: 'Thrissur', company: 'Federal Bank', note: 'Fixed deposit advisor', avatarColor: makeColor(8) },
  { id: 'c46', name: 'Tanvi Saxena', phone: '+91 98188 74021', email: 'tanvi.saxena@gmail.com', birthday: '03 Apr 1998', city: 'Gurugram', company: 'McKinsey', note: 'Debate club president', avatarColor: makeColor(9) },
  { id: 'c47', name: 'Tarun Bajaj', phone: '+91 98104 62910', email: 'tarun.bajaj@gmail.com', birthday: '16 Jun 1991', city: 'Delhi', company: 'Bajaj Realty', note: 'Lease agreement expires Nov 2027', avatarColor: makeColor(10) },
  { id: 'c48', name: 'Uday Narayan', phone: '+91 93412 88043', email: 'uday.narayan@gmail.com', birthday: '27 Sep 1985', city: 'Mysuru', company: 'Silk Emporium', note: 'Direct factory pricing', avatarColor: makeColor(11) },
  { id: 'c49', name: 'Varun Dhawan (DJ)', phone: '+91 98209 31456', email: 'dj.varun@beats.in', birthday: '13 Nov 1993', city: 'Goa', company: 'Sunset Club', note: 'Sound system & lighting rental', avatarColor: makeColor(0) },
  { id: 'c50', name: 'Vidya Balakrishnan', phone: '+91 94431 20945', email: 'vidya.b@gmail.com', birthday: '08 Jan 1990', city: 'Madurai', company: 'Apollo Care', note: 'Pediatrics appointment line', avatarColor: makeColor(1) },
  { id: 'c51', name: 'Vikramaditya Sen', phone: '+91 98305 71289', email: 'vikram.sen@gmail.com', birthday: '24 May 1989', city: 'Kolkata', company: 'PwC India', note: 'Chess club rival, plays Sicilian', avatarColor: makeColor(2) },
  { id: 'c52', name: 'Yashwant Rathore', phone: '+91 98281 60345', email: 'yash.rathore@gmail.com', birthday: '19 Dec 1992', city: 'Bikaner', company: 'Rathore Logistics', note: 'Courier pickup after 4 PM', avatarColor: makeColor(3) },
  { id: 'c53', name: 'Zoya Merchant', phone: '+91 98207 49812', email: 'zoya.m@gmail.com', birthday: '02 Mar 1997', city: 'Mumbai', company: 'Nykaa Fashion', note: 'Stylist, Colaba studio', avatarColor: makeColor(4) },
  { id: 'c54', name: 'Amitabh Saxena', phone: '+91 98112 34890', email: 'amitabh.s@gmail.com', birthday: '11 Oct 1979', city: 'Dehradun', company: 'Doon Valley', note: 'Summer retreat cottage keys', avatarColor: makeColor(5) },
  { id: 'c55', name: 'Devika Sharma', phone: '+91 98160 52104', email: 'devika.s@gmail.com', birthday: '14 Jul 1995', city: 'Shimla', company: 'Apple Orchard', note: 'Ships fresh boxes in October', avatarColor: makeColor(6) },
  { id: 'c56', name: 'Hitesh Solanki', phone: '+91 98255 41098', email: 'hitesh.s@gmail.com', birthday: '28 Feb 1990', city: 'Gandhinagar', company: 'Solanki Auto', note: 'Insurance renewal agent', avatarColor: makeColor(7) },
  { id: 'c57', name: 'Maya Subramanian', phone: '+91 98409 87612', email: 'maya.sub@gmail.com', birthday: '09 Jun 1996', city: 'Chennai', company: 'Freshworks', note: 'Design systems conference', avatarColor: makeColor(8) },
  { id: 'c58', name: 'Rajesh Kumar (Gym)', phone: '+91 98109 22450', email: 'rajesh.fit@gmail.com', birthday: '01 May 1988', city: 'Noida', company: 'Gold’s Gym', note: 'Morning personal trainer 7 AM', avatarColor: makeColor(9) },
  { id: 'c59', name: 'Shreya Chatterjee', phone: '+91 98360 14782', email: 'shreya.ch@gmail.com', birthday: '23 Aug 1994', city: 'Siliguri', company: 'Tea Estates', note: 'Darjeeling first flush supplier', avatarColor: makeColor(10) },
  { id: 'c60', name: 'Vivek Oberoi (CA)', phone: '+91 98200 66781', email: 'ca.vivek@taxpro.in', birthday: '16 Apr 1983', city: 'Mumbai', company: 'TaxPro LLP', note: 'GST audit partner, Nariman Point', avatarColor: makeColor(11) },
];

function sanitizeContact(raw: unknown, idx: number): HypermnesiaContact | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = String(r.name ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);
  const phone = String(r.phone ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 40);
  if (!name) return null;
  const idRaw = String(r.id ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return {
    id: idRaw || `hc_${idx + 1}_${crypto.randomBytes(2).toString('hex')}`,
    name,
    phone: phone || '—',
    email: String(r.email ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 100),
    birthday: String(r.birthday ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 40),
    city: String(r.city ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60),
    company: String(r.company ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80),
    note: String(r.note ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 160),
    avatarColor:
      typeof r.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.avatarColor)
        ? r.avatarColor
        : makeColor(idx),
  };
}

function sortContactsByName(list: HypermnesiaContact[]): HypermnesiaContact[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

export class HypermnesiaHub {
  private contacts: HypermnesiaContact[] = sortContactsByName(DEFAULT_HYPERMNESIA_CONTACTS);
  private config: HypermnesiaConfig = {
    mode: 'hybrid',
    theme: 'auto',
    forceContactId: 'c12', // Farhan Siddiqui by default
    forceTriggerTap: 2,
    peekVibration: 'strong',
    autoScrollTopOnSearch: true,
  };
  private routineLocked = true;
  private liveSearchQuery = '';
  private tapCount = 0;
  private lastSelection: HypermnesiaSelectionEvent | null = null;

  private performerSockets = new Set<WebSocket>();
  private peekSockets = new Set<WebSocket>();

  getPublicState(): HypermnesiaPublicState {
    return {
      config: { ...this.config },
      contacts: this.contacts.map((c) => ({ ...c })),
      contactsCount: this.contacts.length,
      routineLocked: this.routineLocked,
      peekCount: this.peekSockets.size,
      spectatorCount: this.performerSockets.size,
      liveSearchQuery: this.liveSearchQuery,
      tapCount: this.tapCount,
      lastSelection: this.lastSelection
        ? { ...this.lastSelection, contact: { ...this.lastSelection.contact } }
        : null,
    };
  }

  registerPerformer(ws: WebSocket) {
    this.performerSockets.add(ws);
    this.send(ws, { type: 'hm:state', state: this.getPublicState() });
    this.broadcastPeek();
  }

  registerPeek(ws: WebSocket) {
    this.peekSockets.add(ws);
    this.send(ws, { type: 'hm:peek_state', state: this.getPeekState() });
    this.broadcastAll();
  }

  unregister(ws: WebSocket) {
    const a = this.performerSockets.delete(ws);
    const b = this.peekSockets.delete(ws);
    if (a || b) {
      this.broadcastAll();
    }
  }

  getPeekState() {
    const forceContact = this.contacts.find((c) => c.id === this.config.forceContactId) ?? null;
    return {
      mode: this.config.mode,
      peekVibration: this.config.peekVibration,
      forceTriggerTap: this.config.forceTriggerTap,
      forceContact: forceContact ? { ...forceContact } : null,
      liveSearchQuery: this.liveSearchQuery,
      tapCount: this.tapCount,
      spectatorCount: this.performerSockets.size,
      routineLocked: this.routineLocked,
      lastSelection: this.lastSelection
        ? { ...this.lastSelection, contact: { ...this.lastSelection.contact } }
        : null,
      serverNow: Date.now(),
    };
  }

  updateConfig(patch: Partial<HypermnesiaConfig>): HypermnesiaPublicState {
    if (patch.mode === 'free_peek' || patch.mode === 'scroll_force' || patch.mode === 'hybrid') {
      this.config.mode = patch.mode;
    }
    if (
      patch.theme === 'auto' ||
      patch.theme === 'ios' ||
      patch.theme === 'android' ||
      patch.theme === 'samsung'
    ) {
      this.config.theme = patch.theme;
    }
    if (typeof patch.forceContactId === 'string' && this.contacts.some((c) => c.id === patch.forceContactId)) {
      this.config.forceContactId = patch.forceContactId;
    }
    if (patch.forceTriggerTap === 1 || patch.forceTriggerTap === 2 || patch.forceTriggerTap === 3) {
      this.config.forceTriggerTap = patch.forceTriggerTap;
    }
    if (
      patch.peekVibration === 'strong' ||
      patch.peekVibration === 'subtle' ||
      patch.peekVibration === 'off'
    ) {
      this.config.peekVibration = patch.peekVibration;
    }
    if (typeof patch.autoScrollTopOnSearch === 'boolean') {
      this.config.autoScrollTopOnSearch = patch.autoScrollTopOnSearch;
    }
    this.broadcastAll();
    return this.getPublicState();
  }

  replaceContacts(rawList: unknown[]): HypermnesiaPublicState {
    if (!Array.isArray(rawList) || rawList.length === 0) {
      return this.getPublicState();
    }
    const cleaned: HypermnesiaContact[] = [];
    const seen = new Set<string>();
    rawList.slice(0, 500).forEach((item, idx) => {
      const c = sanitizeContact(item, idx);
      if (c && !seen.has(c.id)) {
        seen.add(c.id);
        cleaned.push(c);
      }
    });
    if (cleaned.length > 0) {
      this.contacts = sortContactsByName(cleaned);
      if (!this.contacts.some((c) => c.id === this.config.forceContactId)) {
        this.config.forceContactId = this.contacts[0].id;
      }
      this.tapCount = 0;
      this.lastSelection = null;
      this.broadcastAll();
    }
    return this.getPublicState();
  }

  addOrUpdateContact(raw: unknown): HypermnesiaPublicState {
    const clean = sanitizeContact(raw, this.contacts.length);
    if (!clean) return this.getPublicState();
    const existingIdx = this.contacts.findIndex((c) => c.id === clean.id);
    if (existingIdx >= 0) {
      this.contacts[existingIdx] = clean;
    } else {
      this.contacts.push(clean);
    }
    this.contacts = sortContactsByName(this.contacts);
    this.broadcastAll();
    return this.getPublicState();
  }

  deleteContact(id: string): HypermnesiaPublicState {
    if (this.contacts.length <= 2) return this.getPublicState();
    this.contacts = this.contacts.filter((c) => c.id !== id);
    if (!this.contacts.some((c) => c.id === this.config.forceContactId)) {
      this.config.forceContactId = this.contacts[0].id;
    }
    this.broadcastAll();
    return this.getPublicState();
  }

  resetDefaultContacts(): HypermnesiaPublicState {
    this.contacts = sortContactsByName(DEFAULT_HYPERMNESIA_CONTACTS);
    this.config.forceContactId = 'c12';
    this.tapCount = 0;
    this.lastSelection = null;
    this.broadcastAll();
    return this.getPublicState();
  }

  updateLiveSearch(query: string): void {
    this.liveSearchQuery = String(query || '').slice(0, 80);
    this.broadcastPeek();
  }

  recordContactSelection(params: {
    tappedContactId: string;
    searchQuery?: string;
    overrideForce?: boolean;
  }): { contact: HypermnesiaContact; selection: HypermnesiaSelectionEvent; state: HypermnesiaPublicState } {
    const tapped =
      this.contacts.find((c) => c.id === params.tappedContactId) ?? this.contacts[0];
    this.tapCount += 1;

    const shouldForce =
      Boolean(params.overrideForce) ||
      ((this.config.mode === 'scroll_force' || this.config.mode === 'hybrid') &&
        this.tapCount >= this.config.forceTriggerTap);

    const forceTarget = this.contacts.find((c) => c.id === this.config.forceContactId) ?? tapped;
    const chosen = shouldForce ? forceTarget : tapped;

    const selection: HypermnesiaSelectionEvent = {
      eventId: `hm_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      contact: { ...chosen },
      wasForced: shouldForce && chosen.id !== tapped.id,
      tappedName: shouldForce && chosen.id !== tapped.id ? tapped.name : undefined,
      searchQuery: (params.searchQuery ?? this.liveSearchQuery).slice(0, 80),
      tapCount: this.tapCount,
      selectedAt: Date.now(),
    };

    this.lastSelection = selection;
    this.broadcastAll();
    for (const ws of this.peekSockets) {
      this.send(ws, { type: 'hm:selected', selection });
    }

    return { contact: chosen, selection, state: this.getPublicState() };
  }

  setRoutineLocked(locked: boolean): HypermnesiaPublicState {
    this.routineLocked = Boolean(locked);
    this.broadcastAll();
    return this.getPublicState();
  }

  resetSession(): HypermnesiaPublicState {
    this.tapCount = 0;
    this.liveSearchQuery = '';
    this.lastSelection = null;
    this.routineLocked = true;
    this.broadcastAll();
    for (const ws of this.performerSockets) {
      this.send(ws, { type: 'hm:reset' });
    }
    return this.getPublicState();
  }

  private broadcastPeek() {
    const peek = this.getPeekState();
    for (const ws of this.peekSockets) {
      this.send(ws, { type: 'hm:peek_state', state: peek });
    }
  }

  private broadcastAll() {
    const state = this.getPublicState();
    for (const ws of this.performerSockets) {
      this.send(ws, { type: 'hm:state', state });
    }
    this.broadcastPeek();
  }

  private send(ws: WebSocket, payload: unknown) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }
}
