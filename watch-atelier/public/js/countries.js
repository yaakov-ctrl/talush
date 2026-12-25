// Countries a watchmaker can work in and a client can ask for offers from: ISO 3166-1 codes and plain English names.
// The one list for the server, the demo and every page. Stored values are always the two-letter code.
const LIST = 'AF:Afghanistan|AL:Albania|DZ:Algeria|AD:Andorra|AO:Angola|AG:Antigua and Barbuda|AR:Argentina|AM:Armenia|AU:Australia|AT:Austria|'
  + 'AZ:Azerbaijan|BS:Bahamas|BH:Bahrain|BD:Bangladesh|BB:Barbados|BY:Belarus|BE:Belgium|BZ:Belize|BJ:Benin|BT:Bhutan|BO:Bolivia|'
  + 'BA:Bosnia and Herzegovina|BW:Botswana|BR:Brazil|BN:Brunei|BG:Bulgaria|BF:Burkina Faso|BI:Burundi|KH:Cambodia|CM:Cameroon|CA:Canada|'
  + 'CV:Cape Verde|CF:Central African Republic|TD:Chad|CL:Chile|CN:China|CO:Colombia|KM:Comoros|CG:Congo|CD:Congo (DRC)|CR:Costa Rica|'
  + 'CI:Côte d’Ivoire|HR:Croatia|CU:Cuba|CY:Cyprus|CZ:Czechia|DK:Denmark|DJ:Djibouti|DM:Dominica|DO:Dominican Republic|EC:Ecuador|EG:Egypt|'
  + 'SV:El Salvador|GQ:Equatorial Guinea|ER:Eritrea|EE:Estonia|SZ:Eswatini|ET:Ethiopia|FJ:Fiji|FI:Finland|FR:France|GA:Gabon|GM:Gambia|'
  + 'GE:Georgia|DE:Germany|GH:Ghana|GR:Greece|GD:Grenada|GT:Guatemala|GN:Guinea|GW:Guinea-Bissau|GY:Guyana|HT:Haiti|HN:Honduras|'
  + 'HK:Hong Kong|HU:Hungary|IS:Iceland|IN:India|ID:Indonesia|IR:Iran|IQ:Iraq|IE:Ireland|IL:Israel|IT:Italy|JM:Jamaica|JP:Japan|JO:Jordan|'
  + 'KZ:Kazakhstan|KE:Kenya|KI:Kiribati|XK:Kosovo|KW:Kuwait|KG:Kyrgyzstan|LA:Laos|LV:Latvia|LB:Lebanon|LS:Lesotho|LR:Liberia|LY:Libya|'
  + 'LI:Liechtenstein|LT:Lithuania|LU:Luxembourg|MO:Macao|MG:Madagascar|MW:Malawi|MY:Malaysia|MV:Maldives|ML:Mali|MT:Malta|'
  + 'MH:Marshall Islands|MR:Mauritania|MU:Mauritius|MX:Mexico|FM:Micronesia|MD:Moldova|MC:Monaco|MN:Mongolia|ME:Montenegro|MA:Morocco|'
  + 'MZ:Mozambique|MM:Myanmar|NA:Namibia|NR:Nauru|NP:Nepal|NL:Netherlands|NZ:New Zealand|NI:Nicaragua|NE:Niger|NG:Nigeria|KP:North Korea|'
  + 'MK:North Macedonia|NO:Norway|OM:Oman|PK:Pakistan|PW:Palau|PS:Palestine|PA:Panama|PG:Papua New Guinea|PY:Paraguay|PE:Peru|'
  + 'PH:Philippines|PL:Poland|PT:Portugal|QA:Qatar|RO:Romania|RU:Russia|RW:Rwanda|KN:Saint Kitts and Nevis|LC:Saint Lucia|'
  + 'VC:Saint Vincent and the Grenadines|WS:Samoa|SM:San Marino|ST:São Tomé and Príncipe|SA:Saudi Arabia|SN:Senegal|RS:Serbia|'
  + 'SC:Seychelles|SL:Sierra Leone|SG:Singapore|SK:Slovakia|SI:Slovenia|SB:Solomon Islands|SO:Somalia|ZA:South Africa|KR:South Korea|'
  + 'SS:South Sudan|ES:Spain|LK:Sri Lanka|SD:Sudan|SR:Suriname|SE:Sweden|CH:Switzerland|SY:Syria|TW:Taiwan|TJ:Tajikistan|TZ:Tanzania|'
  + 'TH:Thailand|TL:Timor-Leste|TG:Togo|TO:Tonga|TT:Trinidad and Tobago|TN:Tunisia|TR:Türkiye|TM:Turkmenistan|TV:Tuvalu|UG:Uganda|'
  + 'UA:Ukraine|AE:United Arab Emirates|GB:United Kingdom|US:United States|UY:Uruguay|UZ:Uzbekistan|VU:Vanuatu|VA:Vatican City|'
  + 'VE:Venezuela|VN:Vietnam|YE:Yemen|ZM:Zambia|ZW:Zimbabwe';

/** Every country as [code, name], in alphabetical order of name. */
export const COUNTRIES = LIST.split('|').map((pair) => pair.split(':'));
const NAMES = new Map(COUNTRIES);
// Names people typed before the list existed, and a few they still type.
const ALSO = { uk: 'GB', 'great britain': 'GB', england: 'GB', scotland: 'GB', wales: 'GB', usa: 'US', 'united states of america': 'US', america: 'US',
  turkey: 'TR', 'czech republic': 'CZ', holland: 'NL', 'the netherlands': 'NL', 'ivory coast': 'CI', korea: 'KR', uae: 'AE', schweiz: 'CH', suisse: 'CH', deutschland: 'DE' };
const BY_NAME = new Map([...COUNTRIES.map(([code, name]) => [name.toLowerCase(), code]), ...Object.entries(ALSO)]);

/** The countries offered first when a client chooses where offers come from. The rest sit behind "Other countries…". */
export const REGIONS = ['CH', 'DE', 'JP', 'GB', 'US', 'IT', 'FR'];
/** The most countries one commission can name. */
export const MAX_REGIONS = 12;

/** A code or a country name as someone wrote it -> the code, or '' when it is not a country on the list. */
export function countryCode(value) {
  if (typeof value !== 'string') return '';
  const v = value.trim();
  if (NAMES.has(v.toUpperCase())) return v.toUpperCase();
  return BY_NAME.get(v.toLowerCase()) ?? '';
}

/** The name for a code (or for a name written by hand); '' when there is none. */
export const countryName = (value) => NAMES.get(countryCode(value)) ?? '';

/** "Switzerland", "Switzerland and Japan", "Switzerland, Japan and Italy". Unknown codes are left out. */
export function countryList(codes) {
  const names = (Array.isArray(codes) ? codes : []).map(countryName).filter(Boolean);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
