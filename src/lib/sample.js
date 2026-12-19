// A small sample course so the app can be explored before generating anything.
// The syllabus here is ONLY an example — replace it with the official one.
import { withIds } from '@/lib/syllabus.js';

export function buildSample() {
  const units = withIds([
    {
      name: 'Electronics & Communication',
      chapters: [
        { name: 'Analog Communication', topics: ['Amplitude Modulation (AM)', 'Frequency Modulation (FM)', 'Modulation index', 'Superheterodyne receiver'] },
        { name: 'Digital Communication', topics: ['Sampling theorem', 'PCM', 'ASK, FSK, PSK', 'Multiplexing (TDM, FDM)'] },
      ],
    },
    {
      name: 'Computer Networks',
      chapters: [
        { name: 'Network Models & Devices', topics: ['OSI model', 'TCP/IP model', 'Network devices'] },
        { name: 'IP Addressing', topics: ['IPv4 classes', 'Private IP ranges', 'Subnetting', 'IPv4 header'] },
        { name: 'Protocols', topics: ['TCP vs UDP', 'DNS', 'DHCP', 'Well-known ports'] },
      ],
    },
    {
      name: 'Wireless & Mobile',
      chapters: [
        { name: 'Wireless Standards', topics: ['Wi-Fi (IEEE 802.11)', 'Bluetooth', 'Cellular generations 2G–5G'] },
        { name: 'Antennas & Propagation', topics: ['Antenna types', 'Ground wave', 'Sky wave', 'Space wave'] },
      ],
    },
    {
      name: 'Computer Fundamentals',
      chapters: [{ name: 'Hardware & OS', topics: ['CPU', 'Memory hierarchy', 'Operating system basics'] }],
    },
  ]);

  const examDate = new Date(Date.now() + 45 * 86_400_000).toISOString().slice(0, 10);
  const course = {
    id: 'c_sample',
    name: 'Wireless PSI & Technical Operator (sample)',
    exam: 'Wireless PSI & Technical Operator',
    pattern: 'Objective MCQs — sample structure, replace with the official syllabus',
    examDate,
    language: 'hinglish',
    syllabusText: '',
    units,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const net = units[1];
  const models = net.chapters[0];
  const ip = net.chapters[1];
  const analog = units[0].chapters[0];

  const quicksheet = {
    id: 'i_sample_qs',
    courseId: course.id,
    type: 'quicksheet',
    mode: 'revision',
    language: 'english',
    scope: { chapterIds: [models.id, ip.id], topicIds: [] },
    title: 'Computer Networks — Quick Sheet',
    provider: 'sample',
    createdAt: Date.now() - 3000,
    updatedAt: Date.now() - 3000,
    data: {
      title: 'Chapter 7 — Computer Networks',
      subtitle: 'PSI Wireless Exam | Quick Revision Notes',
      tags: ['Numbers', 'Tricks', 'Traps', 'Last-minute facts'],
      intro: '',
      sections: [
        {
          heading: 'OSI Model — 7 Layers',
          icon: 'layers',
          blocks: [
            {
              type: 'table',
              title: '',
              columns: ['Layer', 'Name', 'Key Function', 'Devices / Protocols'],
              rows: [
                ['7', 'Application', 'User-facing services', 'HTTP, FTP, DNS, SMTP'],
                ['6', 'Presentation', 'Encrypt, compress, translate', 'SSL/TLS, JPEG, ASCII'],
                ['5', 'Session', 'Open / manage / close sessions', 'NetBIOS, RPC'],
                ['4', 'Transport', 'Reliable delivery, ports', 'TCP, UDP'],
                ['3', 'Network', 'Routing using IP address', 'Router, IP, ICMP'],
                ['2', 'Data Link', 'MAC address, framing', 'Switch, Bridge, NIC'],
                ['1', 'Physical', 'Raw bits / signals', 'Hub, Repeater, Cables'],
              ],
            },
            { type: 'trick', text: 'Mnemonic bottom-to-top: **Please Do Not Throw Sausage Pizza Away**' },
            { type: 'alert', text: 'Data unit names: Layer 7-5 = Data | Layer 4 = Segment | Layer 3 = Packet | Layer 2 = Frame | Layer 1 = Bits' },
            {
              type: 'table',
              title: 'TCP/IP vs OSI Mapping',
              columns: ['TCP/IP Layer', 'Maps to OSI Layers'],
              rows: [
                ['Application', 'Application (7) + Presentation (6) + Session (5)'],
                ['Transport', 'Transport (4)'],
                ['Internet', 'Network (3)'],
                ['Network Access', 'Data Link (2) + Physical (1)'],
              ],
            },
          ],
        },
        {
          heading: 'Network Devices — OSI Layer Mapping',
          icon: 'network',
          blocks: [
            {
              type: 'table',
              title: '',
              columns: ['Device', 'OSI Layer', 'Key Point'],
              rows: [
                ['Repeater', 'Layer 1', 'Boosts/regenerates weak signal. No intelligence.'],
                ['Hub', 'Layer 1', 'Broadcasts to ALL devices. Dumb device.'],
                ['Bridge', 'Layer 2', 'Connects 2 LAN segments. Uses MAC. Switch = multi-port bridge.'],
                ['Switch', 'Layer 2', 'Sends only to correct device using MAC address table.'],
                ['Router', 'Layer 3', 'Forwards packets using IP address + routing table.'],
                ['Gateway', 'Layer 7', 'Translates between completely different protocols.'],
                ['Firewall', 'Layer 3/4', 'Filters traffic based on IP, port, protocol rules.'],
              ],
            },
            { type: 'alert', text: 'Hub vs Switch: Hub broadcasts to ALL. Switch delivers ONLY to the correct MAC. Switch is smarter and faster.' },
          ],
        },
        {
          heading: 'IPv4 Classes & Private Ranges',
          icon: 'globe',
          blocks: [
            {
              type: 'table',
              title: '',
              columns: ['Class', 'First Octet Range', 'Default Subnet Mask', 'Used For'],
              rows: [
                ['A', '1 – 126', '255.0.0.0 (/8)', 'Very large networks'],
                ['B', '128 – 191', '255.255.0.0 (/16)', 'Medium networks'],
                ['C', '192 – 223', '255.255.255.0 (/24)', 'Small networks (home/office)'],
                ['D', '224 – 239', '—', 'Multicasting only'],
                ['E', '240 – 255', '—', 'Research / Experimental'],
              ],
            },
            { type: 'trick', text: '127 is missing from Class A — reserved for loopback (127.0.0.1).' },
            { type: 'alert', text: '192.168.x.x = Class C private. 10.x.x.x = Class A private. 172.16–31.x.x = Class B private. Never routed on the internet.' },
          ],
        },
        {
          heading: 'Subnetting Quick Formula',
          icon: 'calculator',
          blocks: [
            { type: 'formula', label: 'Usable hosts per subnet', latex: '\\text{Hosts} = 2^{h} - 2', note: 'h = host bits left. Minus 2 for network and broadcast address.' },
            {
              type: 'table',
              title: 'Borrowing bits from a /24',
              columns: ['Bits Borrowed', 'Subnets (2^n)', 'Hosts per Subnet', 'New Subnet Mask'],
              rows: [
                ['1 bit', '2 subnets', '126 hosts', '/25 = 255.255.255.128'],
                ['2 bits', '4 subnets', '62 hosts', '/26 = 255.255.255.192'],
                ['3 bits', '8 subnets', '30 hosts', '/27 = 255.255.255.224'],
                ['4 bits', '16 subnets', '14 hosts', '/28 = 255.255.255.240'],
              ],
            },
            { type: 'alert', text: 'First address = Network address. Last address = Broadcast address. Both UNUSABLE.' },
          ],
        },
        {
          heading: 'IPv4 Header — Key Fields',
          icon: 'database',
          blocks: [
            {
              type: 'table',
              title: '',
              columns: ['Field', 'Size', 'Purpose — Exam Point'],
              rows: [
                ['Version', '4 bits', 'IPv4 = 4, IPv6 = 6'],
                ['TTL (Time to Live)', '8 bits', 'Decreases by 1 at each router. Packet discarded when TTL = 0.'],
                ['Protocol', '8 bits', 'TCP = 6 | UDP = 17 | ICMP = 1'],
                ['Header Checksum', '16 bits', 'Error detection for header only'],
                ['Source / Destination IP', '32 bits each', 'Stay the SAME for the entire journey'],
                ['Total Length', '16 bits', 'Max packet size = 65,535 bytes'],
              ],
            },
            { type: 'alert', text: 'Protocol numbers: TCP = 6, UDP = 17, ICMP = 1. TTL drops by 1 at every router.' },
          ],
        },
      ],
      lastMinute: [
        'OSI has 7 layers; TCP/IP has 4.',
        'Router = Layer 3 (IP). Switch = Layer 2 (MAC). Hub = Layer 1.',
        'Transport layer PDU = Segment; Network = Packet; Data Link = Frame.',
        '127.0.0.1 = loopback (not in any usable class range).',
        'Usable hosts = 2^h − 2.',
        'IPv4 = 32 bits, IPv6 = 128 bits.',
      ],
    },
  };

  const mcqs = {
    id: 'i_sample_mcq',
    courseId: course.id,
    type: 'mcq',
    mode: 'chapter',
    language: 'english',
    scope: { chapterIds: [models.id, ip.id], topicIds: [] },
    title: 'Networks — Mixed MCQs',
    provider: 'sample',
    createdAt: Date.now() - 2000,
    updatedAt: Date.now() - 2000,
    data: {
      title: 'Computer Networks — Mixed MCQs',
      questions: [
        { q: 'Which OSI layer routes packets using IP addresses?', options: ['Data Link', 'Network', 'Transport', 'Session'], answer: 1, explanation: 'The Network layer (Layer 3) handles logical addressing and routing; routers work here. Data Link uses MAC, Transport uses ports, Session manages dialogues.', difficulty: 'easy', format: 'direct', topic: 'OSI model', trap: '', source: '' },
        { q: 'The protocol data unit (PDU) at the Transport layer of TCP is called a:', options: ['Frame', 'Packet', 'Segment', 'Bit'], answer: 2, explanation: 'Transport = Segment (TCP). Network = Packet, Data Link = Frame, Physical = Bits.', difficulty: 'easy', format: 'direct', topic: 'OSI model', trap: 'Packet vs segment confusion', source: '' },
        { q: 'Consider the following statements:', statements: ['Statement I: A hub forwards an incoming frame to all its ports.', 'Statement II: A switch uses a MAC address table to forward a frame only to the destination port.'], options: ['Both Statement I and Statement II are correct', 'Only Statement I is correct', 'Only Statement II is correct', 'Neither statement is correct'], answer: 0, explanation: 'A hub is a Layer-1 device that repeats to every port; a switch is a Layer-2 device that learns MAC addresses and forwards selectively. Both statements are true.', difficulty: 'medium', format: 'statement', topic: 'Network devices', trap: '', source: '' },
        { q: 'Read the Assertion (A) and Reason (R):', assertion: 'Addresses beginning with 127 are not assigned to hosts in Class A networks.', reason: 'The 127.0.0.0/8 block is reserved for loopback testing.', options: ['Both A and R are true and R is the correct explanation of A', 'Both A and R are true but R is not the correct explanation of A', 'A is true but R is false', 'A is false but R is true'], answer: 0, explanation: '127.x.x.x is reserved for loopback (e.g. 127.0.0.1), which is exactly why it is not used for hosts — so R explains A.', difficulty: 'medium', format: 'assertion-reason', topic: 'IPv4 classes', trap: '', source: '' },
        { q: 'Match the device (List-I) with its OSI layer (List-II):', listI: ['A. Repeater', 'B. Switch', 'C. Router', 'D. Gateway'], listII: ['1. Layer 3', '2. Layer 1', '3. Layer 7', '4. Layer 2'], options: ['A-2, B-4, C-1, D-3', 'A-1, B-2, C-3, D-4', 'A-2, B-1, C-4, D-3', 'A-4, B-2, C-1, D-3'], answer: 0, explanation: 'Repeater → Physical (1), Switch → Data Link (2), Router → Network (3), Gateway → Application (7).', difficulty: 'medium', format: 'match', topic: 'Network devices', trap: '', source: '' },
        { q: 'How many usable host addresses are there in a /27 subnet?', options: ['32', '30', '62', '14'], answer: 1, explanation: '/27 leaves 32 − 27 = 5 host bits → $2^5 - 2 = 30$. 32 forgets the network and broadcast addresses; 62 is /26; 14 is /28.', difficulty: 'medium', format: 'numerical', topic: 'Subnetting', trap: 'Forgetting to subtract 2', source: '' },
        { q: 'Which of the following is NOT a private IPv4 address range?', options: ['10.0.0.0 – 10.255.255.255', '172.16.0.0 – 172.31.255.255', '192.168.0.0 – 192.168.255.255', '172.32.0.0 – 172.47.255.255'], answer: 3, explanation: 'The Class B private block is only 172.16.0.0 to 172.31.255.255. 172.32.x.x is public.', difficulty: 'hard', format: 'not-except', topic: 'Private IP ranges', trap: 'Extending the 172.16 block beyond .31', source: '' },
        { q: 'In the IPv4 header, the Protocol field value for UDP is:', options: ['6', '17', '1', '41'], answer: 1, explanation: 'Protocol numbers: ICMP = 1, TCP = 6, UDP = 17 (41 is IPv6 encapsulation).', difficulty: 'hard', format: 'direct', topic: 'IPv4 header', trap: 'Swapping TCP (6) and UDP (17)', source: '' },
      ],
    },
  };

  const notes = {
    id: 'i_sample_notes',
    courseId: course.id,
    type: 'notes',
    mode: 'scratch',
    depth: 'quick',
    language: 'hinglish',
    scope: { chapterIds: [analog.id], topicIds: [analog.topics[0].id] },
    title: 'Amplitude Modulation — from scratch',
    provider: 'sample',
    createdAt: Date.now() - 1000,
    updatedAt: Date.now() - 1000,
    data: {
      title: 'Amplitude Modulation (AM)',
      subtitle: 'Topic from scratch | Quick concept notes',
      tags: ['Concept', 'Formula', 'Example', 'Traps'],
      intro: 'Modulation ka matlab hai message signal ko ek high-frequency **carrier** par "load" karna taaki wo door tak ja sake. AM mein carrier ki **amplitude** message ke hisaab se change hoti hai, frequency same rehti hai.',
      sections: [
        {
          heading: 'AM kya hai aur kyun chahiye?',
          icon: 'radio',
          blocks: [
            { type: 'analogy', text: 'Socho aapko ek chhota letter (message) doosre shehar bhejna hai. Aap use ek truck (carrier) mein daalte ho. Truck tez aur door tak jaata hai — waise hi high-frequency carrier message ko door tak le jaata hai.' },
            { type: 'points', items: ['Audio signal (20 Hz – 20 kHz) direct bhejne ke liye antenna bahut bada chahiye hoga.', 'High-frequency carrier se antenna chhota ho jaata hai aur multiple stations alag-alag frequency par chal sakte hain.', 'AM mein carrier ki **amplitude** message ke saath badalti hai.'] },
          ],
        },
        {
          heading: 'Modulation Index & Power',
          icon: 'sigma',
          blocks: [
            { type: 'formula', label: 'Modulation index', latex: 'm = \\dfrac{A_m}{A_c}', note: 'A_m = message amplitude, A_c = carrier amplitude. Normal range 0 ≤ m ≤ 1.' },
            { type: 'formula', label: 'Total transmitted power', latex: 'P_t = P_c\\left(1 + \\dfrac{m^2}{2}\\right)', note: 'P_c = carrier power.' },
            { type: 'example', title: 'Worked example', text: 'Carrier power $P_c = 100$ W aur $m = 1$ hai. To $P_t = 100(1 + 1/2) = 150$ W. Sidebands mein sirf 50 W jaata hai — isiliye AM ki max efficiency **33.3%** hai.' },
            { type: 'mistake', text: 'm > 1 ko "zyada achha" samajhna galat hai — m > 1 par **over-modulation** hota hai aur signal distort ho jaata hai.' },
          ],
        },
        {
          heading: 'Bandwidth',
          icon: 'signal',
          blocks: [
            { type: 'formula', label: 'AM bandwidth', latex: 'BW = 2 f_m', note: 'f_m = highest message frequency.' },
            { type: 'example', title: 'Example', text: 'Agar audio ki max frequency 5 kHz hai, to AM bandwidth = 2 × 5 = **10 kHz**.' },
            { type: 'alert', text: 'Exam favourite: AM bandwidth = 2 × f_m, max efficiency (m = 1) = 33.3%.' },
          ],
        },
      ],
      lastMinute: ['m = A_m / A_c', 'P_t = P_c (1 + m²/2)', 'BW = 2 f_m', 'Max efficiency = 33.3% at m = 1', 'm > 1 → over-modulation (distortion)'],
    },
  };

  return { course, items: [quicksheet, mcqs, notes] };
}
