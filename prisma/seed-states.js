const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

// Country-wise states/provinces/regions keyed by ISO2 code.
// Each entry is [name, code].
const STATES_BY_COUNTRY = {
  IN: [
    ['Andhra Pradesh', 'AP'],
    ['Arunachal Pradesh', 'AR'],
    ['Assam', 'AS'],
    ['Bihar', 'BR'],
    ['Chhattisgarh', 'CG'],
    ['Goa', 'GA'],
    ['Gujarat', 'GJ'],
    ['Haryana', 'HR'],
    ['Himachal Pradesh', 'HP'],
    ['Jharkhand', 'JH'],
    ['Karnataka', 'KA'],
    ['Kerala', 'KL'],
    ['Madhya Pradesh', 'MP'],
    ['Maharashtra', 'MH'],
    ['Manipur', 'MN'],
    ['Meghalaya', 'ML'],
    ['Mizoram', 'MZ'],
    ['Nagaland', 'NL'],
    ['Odisha', 'OD'],
    ['Punjab', 'PB'],
    ['Rajasthan', 'RJ'],
    ['Sikkim', 'SK'],
    ['Tamil Nadu', 'TN'],
    ['Telangana', 'TS'],
    ['Tripura', 'TR'],
    ['Uttar Pradesh', 'UP'],
    ['Uttarakhand', 'UK'],
    ['West Bengal', 'WB'],
    ['Andaman and Nicobar Islands', 'AN'],
    ['Chandigarh', 'CH'],
    ['Dadra and Nagar Haveli and Daman and Diu', 'DN'],
    ['Delhi', 'DL'],
    ['Jammu and Kashmir', 'JK'],
    ['Ladakh', 'LA'],
    ['Lakshadweep', 'LD'],
    ['Puducherry', 'PY'],
  ],
  US: [
    ['Alabama', 'AL'], ['Alaska', 'AK'], ['Arizona', 'AZ'], ['Arkansas', 'AR'],
    ['California', 'CA'], ['Colorado', 'CO'], ['Connecticut', 'CT'], ['Delaware', 'DE'],
    ['District of Columbia', 'DC'], ['Florida', 'FL'], ['Georgia', 'GA'], ['Hawaii', 'HI'],
    ['Idaho', 'ID'], ['Illinois', 'IL'], ['Indiana', 'IN'], ['Iowa', 'IA'],
    ['Kansas', 'KS'], ['Kentucky', 'KY'], ['Louisiana', 'LA'], ['Maine', 'ME'],
    ['Maryland', 'MD'], ['Massachusetts', 'MA'], ['Michigan', 'MI'], ['Minnesota', 'MN'],
    ['Mississippi', 'MS'], ['Missouri', 'MO'], ['Montana', 'MT'], ['Nebraska', 'NE'],
    ['Nevada', 'NV'], ['New Hampshire', 'NH'], ['New Jersey', 'NJ'], ['New Mexico', 'NM'],
    ['New York', 'NY'], ['North Carolina', 'NC'], ['North Dakota', 'ND'], ['Ohio', 'OH'],
    ['Oklahoma', 'OK'], ['Oregon', 'OR'], ['Pennsylvania', 'PA'], ['Rhode Island', 'RI'],
    ['South Carolina', 'SC'], ['South Dakota', 'SD'], ['Tennessee', 'TN'], ['Texas', 'TX'],
    ['Utah', 'UT'], ['Vermont', 'VT'], ['Virginia', 'VA'], ['Washington', 'WA'],
    ['West Virginia', 'WV'], ['Wisconsin', 'WI'], ['Wyoming', 'WY'],
  ],
  GB: [
    ['England', 'ENG'], ['Scotland', 'SCT'], ['Wales', 'WLS'], ['Northern Ireland', 'NIR'],
    ['Greater London', 'LND'], ['West Midlands', 'WMD'], ['Greater Manchester', 'MAN'],
    ['West Yorkshire', 'WYK'], ['Merseyside', 'MSY'], ['South Yorkshire', 'SYK'],
    ['Lancashire', 'LAN'], ['Kent', 'KEN'], ['Essex', 'ESS'], ['Hampshire', 'HAM'],
    ['Surrey', 'SRY'], ['Staffordshire', 'STS'],
  ],
  CA: [
    ['Alberta', 'AB'], ['British Columbia', 'BC'], ['Manitoba', 'MB'],
    ['New Brunswick', 'NB'], ['Newfoundland and Labrador', 'NL'], ['Northwest Territories', 'NT'],
    ['Nova Scotia', 'NS'], ['Nunavut', 'NU'], ['Ontario', 'ON'],
    ['Prince Edward Island', 'PE'], ['Quebec', 'QC'], ['Saskatchewan', 'SK'], ['Yukon', 'YT'],
  ],
  AU: [
    ['Australian Capital Territory', 'ACT'], ['New South Wales', 'NSW'],
    ['Northern Territory', 'NT'], ['Queensland', 'QLD'], ['South Australia', 'SA'],
    ['Tasmania', 'TAS'], ['Victoria', 'VIC'], ['Western Australia', 'WA'],
  ],
  AE: [
    ['Abu Dhabi', 'AZ'], ['Ajman', 'AJ'], ['Dubai', 'DU'], ['Fujairah', 'FU'],
    ['Ras Al Khaimah', 'RK'], ['Sharjah', 'SH'], ['Umm Al Quwain', 'UQ'],
  ],
  SA: [
    ['Al Bahah', '11'], ['Al Jawf', '12'], ['Al Madinah', '03'], ['Al-Qassim', '05'],
    ['Asir', '14'], ['Eastern Province', '04'], ['Hail', '06'], ['Jazan', '09'],
    ['Makkah', '02'], ['Najran', '10'], ['Northern Borders', '08'], ['Riyadh', '01'], ['Tabuk', '07'],
  ],
  DE: [
    ['Baden-Württemberg', 'BW'], ['Bavaria', 'BY'], ['Berlin', 'BE'], ['Brandenburg', 'BB'],
    ['Bremen', 'HB'], ['Hamburg', 'HH'], ['Hesse', 'HE'], ['Lower Saxony', 'NI'],
    ['Mecklenburg-Vorpommern', 'MV'], ['North Rhine-Westphalia', 'NW'],
    ['Rhineland-Palatinate', 'RP'], ['Saarland', 'SL'], ['Saxony', 'SN'],
    ['Saxony-Anhalt', 'ST'], ['Schleswig-Holstein', 'SH'], ['Thuringia', 'TH'],
  ],
  FR: [
    ['Auvergne-Rhône-Alpes', 'ARA'], ['Bourgogne-Franche-Comté', 'BFC'], ['Brittany', 'BRE'],
    ['Centre-Val de Loire', 'CVL'], ['Corsica', 'COR'], ['Grand Est', 'GES'],
    ['Hauts-de-France', 'HDF'], ['Île-de-France', 'IDF'], ['Normandy', 'NOR'],
    ['Nouvelle-Aquitaine', 'NAQ'], ['Occitanie', 'OCC'], ['Pays de la Loire', 'PDL'],
    ['Provence-Alpes-Côte d\'Azur', 'PAC'],
  ],
  IT: [
    ['Abruzzo', '65'], ['Aosta Valley', '23'], ['Apulia', '75'], ['Basilicata', '77'],
    ['Calabria', '78'], ['Campania', '72'], ['Emilia-Romagna', '45'], ['Friuli-Venezia Giulia', '36'],
    ['Lazio', '62'], ['Liguria', '42'], ['Lombardy', '25'], ['Marche', '57'],
    ['Molise', '67'], ['Piedmont', '21'], ['Sardinia', '88'], ['Sicily', '82'],
    ['Trentino-Alto Adige', '32'], ['Tuscany', '52'], ['Umbria', '55'], ['Veneto', '34'],
  ],
  ES: [
    ['Andalusia', 'AN'], ['Aragon', 'AR'], ['Asturias', 'AS'], ['Balearic Islands', 'IB'],
    ['Basque Country', 'PV'], ['Canary Islands', 'CN'], ['Cantabria', 'CB'],
    ['Castile and León', 'CL'], ['Castilla-La Mancha', 'CM'], ['Catalonia', 'CT'],
    ['Community of Madrid', 'MD'], ['Extremadura', 'EX'], ['Galicia', 'GA'],
    ['La Rioja', 'RI'], ['Navarre', 'NC'], ['Region of Murcia', 'MC'], ['Valencian Community', 'VC'],
  ],
  CN: [
    ['Anhui', 'AH'], ['Beijing', 'BJ'], ['Chongqing', 'CQ'], ['Fujian', 'FJ'],
    ['Gansu', 'GS'], ['Guangdong', 'GD'], ['Guangxi', 'GX'], ['Guizhou', 'GZ'],
    ['Hainan', 'HI'], ['Hebei', 'HE'], ['Heilongjiang', 'HL'], ['Henan', 'HA'],
    ['Hubei', 'HB'], ['Hunan', 'HN'], ['Inner Mongolia', 'NM'], ['Jiangsu', 'JS'],
    ['Jiangxi', 'JX'], ['Jilin', 'JL'], ['Liaoning', 'LN'], ['Ningxia', 'NX'],
    ['Qinghai', 'QH'], ['Shaanxi', 'SN'], ['Shandong', 'SD'], ['Shanghai', 'SH'],
    ['Shanxi', 'SX'], ['Sichuan', 'SC'], ['Tianjin', 'TJ'], ['Tibet', 'XZ'],
    ['Xinjiang', 'XJ'], ['Yunnan', 'YN'], ['Zhejiang', 'ZJ'],
  ],
  JP: [
    ['Aichi', '23'], ['Chiba', '12'], ['Fukuoka', '40'], ['Hiroshima', '34'],
    ['Hokkaido', '01'], ['Hyogo', '28'], ['Kanagawa', '14'], ['Kyoto', '26'],
    ['Miyagi', '04'], ['Nagano', '20'], ['Okinawa', '47'], ['Osaka', '27'],
    ['Saitama', '11'], ['Shizuoka', '22'], ['Tokyo', '13'],
  ],
  SG: [
    ['Central Region', '01'], ['East Region', '02'], ['North Region', '03'],
    ['North-East Region', '04'], ['West Region', '05'],
  ],
  MY: [
    ['Johor', '01'], ['Kedah', '02'], ['Kelantan', '03'], ['Kuala Lumpur', '14'],
    ['Labuan', '15'], ['Malacca', '04'], ['Negeri Sembilan', '05'], ['Pahang', '06'],
    ['Penang', '07'], ['Perak', '08'], ['Perlis', '09'], ['Putrajaya', '16'],
    ['Sabah', '12'], ['Sarawak', '13'], ['Selangor', '10'], ['Terengganu', '11'],
  ],
  PK: [
    ['Azad Kashmir', 'JK'], ['Balochistan', 'BA'], ['Gilgit-Baltistan', 'GB'],
    ['Islamabad Capital Territory', 'IS'], ['Khyber Pakhtunkhwa', 'KP'],
    ['Punjab', 'PB'], ['Sindh', 'SD'],
  ],
  BD: [
    ['Barishal', 'A'], ['Chattogram', 'B'], ['Dhaka', 'C'], ['Khulna', 'D'],
    ['Mymensingh', 'H'], ['Rajshahi', 'E'], ['Rangpur', 'F'], ['Sylhet', 'G'],
  ],
  NP: [
    ['Bagmati Province', 'P3'], ['Gandaki Province', 'P4'], ['Karnali Province', 'P6'],
    ['Koshi Province', 'P1'], ['Lumbini Province', 'P5'], ['Madhesh Province', 'P2'],
    ['Sudurpashchim Province', 'P7'],
  ],
  LK: [
    ['Central Province', '2'], ['Eastern Province', '5'], ['North Central Province', '7'],
    ['North Western Province', '6'], ['Northern Province', '4'], ['Sabaragamuwa Province', '9'],
    ['Southern Province', '3'], ['Uva Province', '8'], ['Western Province', '1'],
  ],
  BR: [
    ['Acre', 'AC'], ['Alagoas', 'AL'], ['Amapá', 'AP'], ['Amazonas', 'AM'],
    ['Bahia', 'BA'], ['Ceará', 'CE'], ['Distrito Federal', 'DF'], ['Espírito Santo', 'ES'],
    ['Goiás', 'GO'], ['Maranhão', 'MA'], ['Mato Grosso', 'MT'], ['Mato Grosso do Sul', 'MS'],
    ['Minas Gerais', 'MG'], ['Pará', 'PA'], ['Paraíba', 'PB'], ['Paraná', 'PR'],
    ['Pernambuco', 'PE'], ['Piauí', 'PI'], ['Rio de Janeiro', 'RJ'], ['Rio Grande do Norte', 'RN'],
    ['Rio Grande do Sul', 'RS'], ['Rondônia', 'RO'], ['Roraima', 'RR'], ['Santa Catarina', 'SC'],
    ['São Paulo', 'SP'], ['Sergipe', 'SE'], ['Tocantins', 'TO'],
  ],
  MX: [
    ['Aguascalientes', 'AGU'], ['Baja California', 'BCN'], ['Baja California Sur', 'BCS'],
    ['Campeche', 'CAM'], ['Chiapas', 'CHP'], ['Chihuahua', 'CHH'], ['Coahuila', 'COA'],
    ['Colima', 'COL'], ['Durango', 'DUR'], ['Guanajuato', 'GUA'], ['Guerrero', 'GRO'],
    ['Hidalgo', 'HID'], ['Jalisco', 'JAL'], ['Mexico City', 'CMX'], ['Mexico State', 'MEX'],
    ['Michoacán', 'MIC'], ['Morelos', 'MOR'], ['Nayarit', 'NAY'], ['Nuevo León', 'NLE'],
    ['Oaxaca', 'OAX'], ['Puebla', 'PUE'], ['Querétaro', 'QUE'], ['Quintana Roo', 'ROO'],
    ['San Luis Potosí', 'SLP'], ['Sinaloa', 'SIN'], ['Sonora', 'SON'], ['Tabasco', 'TAB'],
    ['Tamaulipas', 'TAM'], ['Tlaxcala', 'TLA'], ['Veracruz', 'VER'], ['Yucatán', 'YUC'], ['Zacatecas', 'ZAC'],
  ],
  NL: [
    ['Drenthe', 'DR'], ['Flevoland', 'FL'], ['Friesland', 'FR'], ['Gelderland', 'GE'],
    ['Groningen', 'GR'], ['Limburg', 'LI'], ['North Brabant', 'NB'], ['North Holland', 'NH'],
    ['Overijssel', 'OV'], ['South Holland', 'ZH'], ['Utrecht', 'UT'], ['Zeeland', 'ZE'],
  ],
  BE: [
    ['Antwerp', 'VAN'], ['Brussels-Capital Region', 'BRU'], ['East Flanders', 'VOV'],
    ['Flemish Brabant', 'VBR'], ['Hainaut', 'WHT'], ['Liège', 'WLG'], ['Limburg', 'VLI'],
    ['Luxembourg', 'WLX'], ['Namur', 'WNA'], ['Walloon Brabant', 'WBR'], ['West Flanders', 'VWV'],
  ],
  CH: [
    ['Aargau', 'AG'], ['Basel-Stadt', 'BS'], ['Bern', 'BE'], ['Fribourg', 'FR'],
    ['Geneva', 'GE'], ['Lucerne', 'LU'], ['St. Gallen', 'SG'], ['Ticino', 'TI'],
    ['Vaud', 'VD'], ['Zurich', 'ZH'],
  ],
  AT: [
    ['Burgenland', '1'], ['Carinthia', '2'], ['Lower Austria', '3'], ['Salzburg', '5'],
    ['Styria', '6'], ['Tyrol', '7'], ['Upper Austria', '4'], ['Vienna', '9'], ['Vorarlberg', '8'],
  ],
  ZA: [
    ['Eastern Cape', 'EC'], ['Free State', 'FS'], ['Gauteng', 'GP'], ['KwaZulu-Natal', 'KZN'],
    ['Limpopo', 'LP'], ['Mpumalanga', 'MP'], ['North West', 'NW'], ['Northern Cape', 'NC'], ['Western Cape', 'WC'],
  ],
  NZ: [
    ['Auckland', 'AUK'], ['Bay of Plenty', 'BOP'], ['Canterbury', 'CAN'], ['Hawke\'s Bay', 'HKB'],
    ['Manawatu-Wanganui', 'MWT'], ['Northland', 'NTL'], ['Otago', 'OTA'], ['Southland', 'STL'],
    ['Taranaki', 'TKI'], ['Waikato', 'WKO'], ['Wellington', 'WGN'],
  ],
  IE: [
    ['Carlow', 'CW'], ['Cavan', 'CN'], ['Clare', 'CE'], ['Cork', 'CO'], ['Donegal', 'DL'],
    ['Dublin', 'D'], ['Galway', 'G'], ['Kerry', 'KY'], ['Kildare', 'KE'], ['Kilkenny', 'KK'],
    ['Limerick', 'LK'], ['Meath', 'MH'], ['Tipperary', 'TA'], ['Waterford', 'WD'], ['Wexford', 'WX'],
  ],
  ID: [
    ['Bali', 'BA'], ['Banten', 'BT'], ['Central Java', 'JT'], ['East Java', 'JI'],
    ['Jakarta', 'JK'], ['North Sumatra', 'SU'], ['South Sulawesi', 'SN'], ['West Java', 'JB'],
    ['Yogyakarta', 'YO'],
  ],
  TH: [
    ['Bangkok', '10'], ['Chiang Mai', '50'], ['Chonburi', '20'], ['Khon Kaen', '40'],
    ['Nakhon Ratchasima', '30'], ['Nonthaburi', '12'], ['Phuket', '83'], ['Songkhla', '90'],
  ],
  VN: [
    ['Can Tho', 'CT'], ['Da Nang', 'DN'], ['Hai Phong', 'HP'], ['Hanoi', 'HN'], ['Ho Chi Minh City', 'SG'],
  ],
  PH: [
    ['Calabarzon', '40'], ['Central Luzon', '03'], ['Central Visayas', '07'],
    ['Davao Region', '11'], ['Metro Manila', 'NCR'], ['Western Visayas', '06'],
  ],
  KR: [
    ['Busan', '26'], ['Daegu', '27'], ['Daejeon', '30'], ['Gwangju', '29'],
    ['Gyeonggi', '41'], ['Incheon', '28'], ['Jeju', '49'], ['Seoul', '11'], ['Ulsan', '31'],
  ],
  TW: [
    ['Kaohsiung', 'KHH'], ['New Taipei', 'NWT'], ['Taichung', 'TXG'],
    ['Tainan', 'TNN'], ['Taipei', 'TPE'], ['Taoyuan', 'TAO'],
  ],
  HK: [
    ['Hong Kong Island', 'HK'], ['Kowloon', 'KLN'], ['New Territories', 'NT'],
  ],
  QA: [
    ['Al Daayen', 'DA'], ['Al Khor', 'KH'], ['Al Rayyan', 'RA'], ['Al Wakrah', 'WA'],
    ['Doha', 'DO'], ['Umm Salal', 'US'],
  ],
  KW: [
    ['Al Ahmadi', 'AH'], ['Al Asimah', 'KU'], ['Al Farwaniyah', 'FA'],
    ['Al Jahra', 'JA'], ['Hawalli', 'HA'], ['Mubarak Al-Kabeer', 'MU'],
  ],
  BH: [
    ['Capital Governorate', '13'], ['Muharraq Governorate', '15'],
    ['Northern Governorate', '17'], ['Southern Governorate', '14'],
  ],
  OM: [
    ['Al Batinah North', 'BS'], ['Al Batinah South', 'BJ'], ['Al Dakhiliyah', 'DA'],
    ['Dhofar', 'ZU'], ['Musandam', 'MU'], ['Muscat', 'MA'],
  ],
  TR: [
    ['Ankara', '06'], ['Antalya', '07'], ['Bursa', '16'], ['Gaziantep', '27'],
    ['Istanbul', '34'], ['Izmir', '35'], ['Konya', '42'],
  ],
  RU: [
    ['Moscow', 'MOW'], ['Moscow Oblast', 'MOS'], ['Novosibirsk Oblast', 'NVS'],
    ['Saint Petersburg', 'SPE'], ['Sverdlovsk Oblast', 'SVE'], ['Tatarstan', 'TA'],
  ],
  EG: [
    ['Alexandria', 'ALX'], ['Aswan', 'ASN'], ['Cairo', 'C'], ['Giza', 'GZ'],
    ['Luxor', 'LX'], ['Port Said', 'PTS'], ['Red Sea', 'BA'], ['Suez', 'SUZ'],
  ],
  NG: [
    ['Abuja FCT', 'FC'], ['Anambra', 'AN'], ['Enugu', 'EN'], ['Kaduna', 'KD'],
    ['Kano', 'KN'], ['Lagos', 'LA'], ['Ogun', 'OG'], ['Oyo', 'OY'], ['Rivers', 'RI'],
  ],
  KE: [
    ['Kiambu', '13'], ['Kisumu', '17'], ['Mombasa', '28'], ['Nairobi', '30'], ['Nakuru', '31'],
  ],
  PL: [
    ['Greater Poland', '30'], ['Lesser Poland', '12'], ['Lower Silesia', '02'],
    ['Masovia', '14'], ['Pomerania', '22'], ['Silesia', '24'],
  ],
  PT: [
    ['Aveiro', '01'], ['Braga', '03'], ['Coimbra', '06'], ['Faro', '08'],
    ['Lisbon', '11'], ['Madeira', '30'], ['Porto', '13'], ['Setúbal', '15'],
  ],
  SE: [
    ['Skåne', 'M'], ['Stockholm', 'AB'], ['Uppsala', 'C'], ['Västra Götaland', 'O'],
  ],
  NO: [
    ['Agder', '42'], ['Oslo', '03'], ['Rogaland', '11'], ['Trøndelag', '50'], ['Vestland', '46'],
  ],
  DK: [
    ['Capital Region', '84'], ['Central Denmark', '82'], ['North Denmark', '81'],
    ['Region of Southern Denmark', '83'], ['Region Zealand', '85'],
  ],
  FI: [
    ['Central Finland', '08'], ['Pirkanmaa', '11'], ['Southwest Finland', '19'], ['Uusimaa', '18'],
  ],
  GR: [
    ['Attica', 'I'], ['Central Macedonia', 'B'], ['Crete', 'M'], ['Thessaly', 'E'],
  ],
  IL: [
    ['Central District', 'M'], ['Haifa District', 'HA'], ['Jerusalem District', 'JM'],
    ['Northern District', 'Z'], ['Southern District', 'D'], ['Tel Aviv District', 'TA'],
  ],
  AR: [
    ['Buenos Aires', 'B'], ['Autonomous City of Buenos Aires', 'C'],
    ['Córdoba', 'X'], ['Mendoza', 'M'], ['Santa Fe', 'S'],
  ],
  CO: [
    ['Antioquia', 'ANT'], ['Atlántico', 'ATL'], ['Bogotá D.C.', 'DC'],
    ['Cundinamarca', 'CUN'], ['Valle del Cauca', 'VAC'],
  ],
  AF: [['Kabul', 'KAB'], ['Herat', 'HER'], ['Kandahar', 'KAN'], ['Balkh', 'BAL']],
  AL: [['Tirana', '11'], ['Durrës', '02'], ['Vlorë', '12'], ['Shkodër', '10']],
  DZ: [['Algiers', '16'], ['Oran', '31'], ['Constantine', '25'], ['Annaba', '23']],
  AD: [['Andorra la Vella', '07'], ['Escaldes-Engordany', '08'], ['Encamp', '03']],
  AO: [['Luanda', 'LUA'], ['Benguela', 'BGU'], ['Huambo', 'HUA']],
  AM: [['Yerevan', 'ER'], ['Ararat', 'AR'], ['Kotayk', 'KT'], ['Shirak', 'SH']],
  AZ: [['Baku', 'BA'], ['Ganja', 'GA'], ['Sumqayit', 'SM']],
  HR: [['Zagreb', '21'], ['Split-Dalmatia', '17'], ['Primorje-Gorski Kotar', '08']],
  CY: [['Nicosia', '01'], ['Limassol', '02'], ['Larnaca', '03'], ['Paphos', '05']],
  CZ: [['Prague', '10'], ['South Moravian', '64'], ['Central Bohemian', '20']],
  EE: [['Harju', '37'], ['Tartu', '78'], ['Ida-Viru', '44']],
  GE: [['Tbilisi', 'TB'], ['Adjara', 'AJ'], ['Imereti', 'IM']],
  HU: [['Budapest', 'BU'], ['Pest', 'PE'], ['Győr-Moson-Sopron', 'GS']],
  IS: [['Capital Region', '1'], ['Southern Peninsula', '2'], ['Northeastern Region', '6']],
  JO: [['Amman', 'AM'], ['Irbid', 'IR'], ['Zarqa', 'AZ'], ['Aqaba', 'AQ']],
  KZ: [['Almaty', '75'], ['Astana', '71'], ['Shymkent', '79'], ['Karaganda', '35']],
  LV: [['Riga', 'RIX'], ['Jūrmala', 'JUR'], ['Liepāja', 'LPX']],
  LB: [['Beirut', 'BH'], ['Mount Lebanon', 'JL'], ['North', 'AS'], ['South', 'JA']],
  LT: [['Vilnius', 'VL'], ['Kaunas', 'KU'], ['Klaipėda', 'KL']],
  LU: [['Luxembourg', 'L'], ['Esch-sur-Alzette', 'E'], ['Diekirch', 'D']],
  MV: [['Malé', 'MLE'], ['Addu City', '01'], ['Haa Alif', '07']],
  MT: [['Valletta', '60'], ['Birkirkara', '04'], ['Sliema', '56']],
  MU: [['Port Louis', 'PL'], ['Plaines Wilhems', 'PW'], ['Flacq', 'FL']],
  MC: [['Monaco-Ville', 'MV'], ['Monte Carlo', 'MC'], ['La Condamine', 'CO']],
  MN: [['Ulaanbaatar', '1'], ['Darkhan-Uul', '037'], ['Orkhon', '035']],
  MA: [['Casablanca-Settat', '06'], ['Rabat-Salé-Kénitra', '04'], ['Marrakesh-Safi', '07'], ['Tangier-Tetouan-Al Hoceima', '01']],
  RO: [['Bucharest', 'B'], ['Cluj', 'CJ'], ['Timiș', 'TM'], ['Iași', 'IS']],
  SK: [['Bratislava', 'BL'], ['Košice', 'KI'], ['Žilina', 'ZI']],
  SI: [['Ljubljana', '061'], ['Maribor', '070'], ['Celje', '011']],
  UA: [['Kyiv', '30'], ['Lviv', '46'], ['Kharkiv', '63'], ['Odesa', '51']],
  UY: [['Montevideo', 'MO'], ['Canelones', 'CA'], ['Maldonado', 'MA']],
  UZ: [['Tashkent', 'TK'], ['Samarkand', 'SA'], ['Bukhara', 'BU']],
  VE: [['Capital District', 'A'], ['Miranda', 'M'], ['Zulia', 'V'], ['Carabobo', 'G']],
  ZM: [['Lusaka', '09'], ['Copperbelt', '08'], ['Southern', '07']],
  ZW: [['Harare', 'HA'], ['Bulawayo', 'BU'], ['Manicaland', 'MA']],
};

async function main() {
  const countries = await prisma.country.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, iso2: true },
  });

  const countryByIso2 = new Map(
    countries.map((c) => [String(c.iso2 || '').trim().toUpperCase(), c])
  );

  let totalInserted = 0;
  let countriesSeeded = 0;

  for (const [iso2, states] of Object.entries(STATES_BY_COUNTRY)) {
    const country = countryByIso2.get(iso2);
    if (!country) continue;

    const data = states.map(([name, code]) => ({
      name,
      code: code || null,
      countryId: country.id,
      isActive: true,
    }));

    const res = await prisma.state.createMany({
      data,
      skipDuplicates: true,
    });

    totalInserted += res.count;
    countriesSeeded += 1;
  }

  const totalStates = await prisma.state.count();
  console.log(
    `Seeded states for ${countriesSeeded} countries (${totalInserted} newly inserted, ${totalStates} total in DB).`
  );
}

main()
  .catch((err) => {
    console.error('SEED STATES ERROR:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
