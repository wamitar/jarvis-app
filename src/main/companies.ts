// Curated job boards, each checked against the live public endpoint on 2026-11-14.
// big = searched in Canada and the USA: large employers plus larger hardware startups.
// Boards marked false only contribute Ontario jobs.
// In the USA, only the household names in KNOWN are kept everywhere. Every other employer's US jobs are
// kept only in California, Texas, Florida and New York City (see checkJob in filter.ts).
import type { Board } from '../shared/types'
import type { FieldFamily } from '../shared/fields'

const b = (company: string, ats: Board['ats'], id: string, big = true): Board => ({ company, ats, id, big })

/** Large, very well known employers: their US internships are kept in any state, and their UK internships are kept. */
export const KNOWN = new Set([
  'SpaceX', 'Anduril', 'Waymo', 'Zoox', 'Neuralink', 'Lucid Motors', 'Rocket Lab', 'Blue Origin', 'Boston Dynamics', 'Figure',
  'NVIDIA', 'AMD', 'Intel', 'Qualcomm', 'Samsung', 'Cisco', 'Broadcom', 'Micron', 'Applied Materials', 'HP',
  'Amazon', 'Apple', 'Google', 'Microsoft', 'Netflix', 'OpenAI', 'Anthropic', 'xAI', 'Meta', 'Tesla',
  'Boeing', 'Northrop Grumman', 'RTX (Collins, Pratt & Whitney, Raytheon)', 'GE Aerospace', 'GE Vernova', 'GE HealthCare', 'L3Harris',
  'General Motors', 'Ford', 'Honeywell', 'Bosch', 'Caterpillar', '3M', 'Medtronic', 'Shell', 'Chevron', 'Bombardier', 'Magna',
  // Global engineering names with large UK sites; their UK internships are kept too (UK jobs need a KNOWN employer)
  'Rolls-Royce', 'Airbus', 'Cummins', 'ABB', 'Stryker', 'KLA', 'Analog Devices', 'Hitachi', 'Thales', 'IBM',
  // Well-known engineering employers that the SimplifyJobs list brings in (added 2026-11-22)
  'Texas Instruments', 'Rockwell Automation', 'Garmin', 'Hewlett Packard Enterprise', 'Keysight', 'onsemi', 'Toyota',
  'Toyota Research Institute', 'Bose', 'GlobalFoundries', 'Westinghouse', 'Procter & Gamble', 'Philips', 'ASML',
  'BorgWarner', 'Oshkosh', 'Western Digital', 'Formlabs', 'Danaher', 'Intuitive Surgical', 'Lockheed Martin',
  'General Dynamics', 'BAE Systems', 'Leonardo', 'MBDA',
  // Major UK engineering employers (added 2026-11-23, so their UK internships and placements are kept)
  'Jaguar Land Rover', 'Dyson', 'McLaren', 'Mercedes-AMG Petronas F1', 'Red Bull Racing', 'Williams Racing', 'Aston Martin',
  'Aston Martin F1', 'Alpine F1', 'Haas F1 Team', 'Cadillac F1', 'Ferrari', 'Racing Bulls', 'Audi F1 (Sauber)',
  'Bentley Motors', 'JCB', 'Arup', 'Mott MacDonald', 'Atkins', 'AECOM', 'Babcock', 'QinetiQ', 'Ricardo', 'Renishaw',
  'Siemens', 'National Grid', 'Network Rail', 'EDF', 'Sellafield', 'Unilever', 'GSK', 'AstraZeneca', 'Arm', 'Nissan', 'Ocado'
])

/** F1 teams; filter.ts gives them 12-month placements and their Italian/Swiss/French jobs. */
export const MOTORSPORT = new Set([
  'Mercedes-AMG Petronas F1', 'Red Bull Racing', 'McLaren', 'Williams Racing', 'Aston Martin F1', 'Alpine F1', 'Haas F1 Team',
  'Cadillac F1', 'Ferrari', 'Racing Bulls', 'Audi F1 (Sauber)'
])

/**
 * U.S. defense contractors whose U.S. roles need U.S.-person status (export control or clearance), even when a
 * posting does not say so. Their U.S. jobs are left out; their Canadian jobs (L3Harris WESCAM, Pratt & Whitney
 * Canada and so on) are kept, since those do not need it.
 */
export const US_DEFENSE = new Set([
  'Anduril', 'Northrop Grumman', 'RTX (Collins, Pratt & Whitney, Raytheon)', 'L3Harris', 'Leidos', 'Leonardo DRS',
  'Saronic', 'Epirus', 'Chaos Industries', 'Hermeus', 'Hadrian', 'Curtiss-Wright', 'Lockheed Martin', 'General Dynamics', 'BAE Systems'
])

export const BOARDS: Board[] = [
  // Greenhouse
  b('SpaceX', 'greenhouse', 'spacex'), b('Anduril', 'greenhouse', 'andurilindustries'), b('Relativity Space', 'greenhouse', 'relativity'),
  b('Lucid Motors', 'greenhouse', 'lucidmotors'), b('Waymo', 'greenhouse', 'waymo'), b('Nuro', 'greenhouse', 'nuro'),
  b('Figure', 'greenhouse', 'figureai'), b('Archer Aviation', 'greenhouse', 'archer56'), b('Rocket Lab', 'greenhouse', 'rocketlab'),
  b('Astranis', 'greenhouse', 'astranis'), b('Axon', 'greenhouse', 'axon'), b('Zipline', 'greenhouse', 'flyzipline'),
  b('Formlabs', 'greenhouse', 'formlabs'), b('Neuralink', 'greenhouse', 'neuralink'), b('Redwood Materials', 'greenhouse', 'redwoodmaterials'),
  b('Samsara', 'greenhouse', 'samsara'), b('Verkada', 'greenhouse', 'verkada'), b('Peloton', 'greenhouse', 'peloton'),
  b('Motional', 'greenhouse', 'motional'), b('Agility Robotics', 'greenhouse', 'agilityrobotics'), b('Apptronik', 'greenhouse', 'apptronik'),
  b('Ursa Major', 'greenhouse', 'ursamajor'), b('Varda Space', 'greenhouse', 'vardaspace'), b('Kairos Power', 'greenhouse', 'kairospower'),
  b('Oklo', 'greenhouse', 'oklo'), b('Locus Robotics', 'greenhouse', 'locusrobotics', false), b('Markforged', 'greenhouse', 'markforged', false),
  b('Heart Aerospace', 'greenhouse', 'heartaerospace'), b('Geotab', 'greenhouse', 'geotab', false), b('Tulip', 'greenhouse', 'tulip', false),
  // Lever
  b('Zoox', 'lever', 'zoox'), b('Bright Machines', 'lever', 'brightmachines', false), b('Kepler Communications', 'lever', 'kepler', false),
  b('Waabi', 'lever', 'waabi', false), b('Osaro', 'lever', 'osaro', false), b('Voltus', 'lever', 'voltus', false), b('Attabotics', 'lever', 'attabotics', false),
  // Ashby
  b('Skydio', 'ashby', 'skydio'), b('Saronic', 'ashby', 'saronic'), b('1X', 'ashby', '1x'), b('Antares', 'ashby', 'antares'),
  b('Gecko Robotics', 'ashby', 'gecko-robotics'), b('Physical Intelligence', 'ashby', 'physicalintelligence'),
  b('Picogrid', 'ashby', 'picogrid', false), b('Radiant', 'ashby', 'radiant'), b('Regent', 'ashby', 'regent'),
  b('Sanctuary AI', 'ashby', 'sanctuary', false), b('Salient Motion', 'ashby', 'salient', false), b('Pivotal', 'ashby', 'pivotal', false),
  // Workday (tenant|datacentre|site)
  b('NVIDIA', 'workday', 'nvidia|wd5|NVIDIAExternalCareerSite'), b('Boeing', 'workday', 'boeing|wd1|EXTERNAL_CAREERS'),
  b('General Motors', 'workday', 'generalmotors|wd5|Careers_GM'), b('Northrop Grumman', 'workday', 'ngc|wd1|Northrop_Grumman_External_Site'),
  b('RTX (Collins, Pratt & Whitney, Raytheon)', 'workday', 'globalhr|wd5|REC_RTX_Ext_Gateway'), b('GE Aerospace', 'workday', 'geaerospace|wd5|GE_ExternalSite'),
  b('GE Vernova', 'workday', 'gevernova|wd5|Vernova_ExternalSite'), b('GE HealthCare', 'workday', 'gehc|wd5|GEHC_ExternalSite'),
  b('Caterpillar', 'workday', 'cat|wd5|CaterpillarCareers'), b('3M', 'workday', '3m|wd1|Search'), b('Medtronic', 'workday', 'medtronic|wd1|MedtronicCareers'),
  b('Stryker', 'workday', 'stryker|wd1|StrykerCareers'), b('Applied Materials', 'workday', 'amat|wd1|External'), b('KLA', 'workday', 'kla|wd1|Search'),
  b('Micron', 'workday', 'micron|wd1|External'), b('Blue Origin', 'workday', 'blueorigin|wd5|BlueOrigin'),
  b('Boston Dynamics', 'workday', 'bostondynamics|wd1|Boston_Dynamics'), b('Magna', 'workday', 'magna|wd3|Magna'), b('CAE', 'workday', 'cae|wd3|career'),
  b('Analog Devices', 'workday', 'analogdevices|wd1|External'), b('HP', 'workday', 'hp|wd5|ExternalCareerSite'),
  b('Johnson Controls', 'workday', 'jci|wd5|JCI'), b('Carrier', 'workday', 'carrier|wd5|jobs'), b('Abbott', 'workday', 'abbott|wd5|abbottcareers'),
  b('Philips', 'workday', 'philips|wd3|jobs-and-careers'), b('Thermo Fisher', 'workday', 'thermofisher|wd5|ThermoFisherCareers'),
  b('Oshkosh', 'workday', 'oshkoshcorporation|wd5|Oshkosh'), b('Jabil', 'workday', 'jabil|wd5|Jabil_Careers'), b('ITW', 'workday', 'itw|wd5|External'),
  b('Rockwell Automation', 'workday', 'rockwellautomation|wd1|External_Rockwell_Automation'), b('Curtiss-Wright', 'workday', 'curtisswright|wd1|CW_External_Career_Site'),
  b('Woodward', 'workday', 'woodward|wd5|Woodward'), b('Xylem', 'workday', 'xylem|wd5|xylem-careers'), b('Danaher', 'workday', 'danaher|wd1|DanaherJobs'),
  b('Allegion', 'workday', 'allegion|wd5|careers'), b('Baxter', 'workday', 'baxter|wd1|baxter'), b('Leidos', 'workday', 'leidos|wd5|External'),
  b('Motorola Solutions', 'workday', 'motorolasolutions|wd5|Careers'), b('Ciena', 'workday', 'ciena|wd5|Careers'),
  b('Edwards Lifesciences', 'workday', 'edwards|wd5|EdwardsCareers'), b('Illumina', 'workday', 'illumina|wd1|illumina-careers'),
  b('DuPont', 'workday', 'dupont|wd5|Jobs'), b('Shell', 'workday', 'shell|wd3|ShellCareers'), b('Chevron', 'workday', 'chevron|wd5|jobs'),
  // Big tech with their own careers sites (Tesla answers Access Denied to every automated reader, so it is not here; Meta and IBM use their own search calls, see meta-ibm.ts)
  b('Amazon', 'amazon', 'amazon'), b('Meta', 'meta', 'metacareers.com'), b('IBM', 'ibm', 'ibm.com'), b('AMD', 'jibe', 'careers.amd.com'), b('Apple', 'apple', 'apple'), b('Google', 'google', 'google'),
  b('Microsoft', 'eightfold', 'apply.careers.microsoft.com|microsoft.com|pcsx'), b('Netflix', 'eightfold', 'explore.jobs.netflix.net|netflix.com|v2'),
  b('Ford', 'oracle', 'efds.fa.em5.oraclecloud.com|CX_1'), b('Honeywell', 'oracle', 'ibqbjb.fa.ocs.oraclecloud.com|CX_1'), b('Texas Instruments', 'oracle', 'edbz.fa.us2.oraclecloud.com|CX'), b('Toyota', 'workday', 'toyota|wd503|TMNA'), b('Bosch', 'smartrecruiters', 'BoschGroup'),
  // AI labs and more large hardware employers
  b('OpenAI', 'ashby', 'openai'), b('Anthropic', 'greenhouse', 'anthropic'), b('Cerebras', 'ashby', 'cerebras'),
  // xAI: its Greenhouse board (xai) was taken down (API and page 404 on 2026-12-02) and no other public board was found, so it is not read.
  b('Intel', 'workday', 'intel|wd1|External'), b('Qualcomm', 'workday', 'qualcomm|wd12|External'), b('Samsung', 'workday', 'sec|wd3|Samsung_Careers'),
  b('Cisco', 'workday', 'cisco|wd5|Cisco_Careers'), b('Broadcom', 'workday', 'broadcom|wd1|External_Career'), b('Marvell', 'workday', 'marvell|wd1|MarvellCareers'),
  b('GlobalFoundries', 'workday', 'globalfoundries|wd1|External'), b('Microchip', 'workday', 'microchiphr|wd5|External'), b('Logitech', 'workday', 'logitech|wd5|Logitech'),
  b('Aptiv', 'workday', 'aptiv|wd5|APTIV_CAREERS'), b('BorgWarner', 'workday', 'borgwarner|wd5|BorgWarner_Careers'), b('Baker Hughes', 'workday', 'bakerhughes|wd5|BakerHughes'),
  b('Dow', 'workday', 'dow|wd1|ExternalCareers'), b('BD', 'workday', 'bdx|wd1|EXTERNAL_CAREER_SITE_USA'), b('Dexcom', 'workday', 'dexcom|wd1|Dexcom'),
  b('Insulet', 'workday', 'insulet|wd5|insuletcareers'), b('ResMed', 'workday', 'resmed|wd3|ResMed_External_Careers'), b('Agilent', 'workday', 'agilent|wd5|Agilent_Careers'),
  b('Cognex', 'workday', 'cognex|wd1|External_Career_Site'), b('Trimble', 'workday', 'trimble|wd1|TrimbleCareers'), b('Sierra Space', 'workday', 'sierraspace|wd1|Sierra_Space_External_Career_Site'),
  b('Scout Motors', 'greenhouse', 'scoutmotors'), b('Wing', 'greenhouse', 'wing'), b('Planet Labs', 'greenhouse', 'planetlabs'), b('IonQ', 'greenhouse', 'ionq'),
  b('PsiQuantum', 'greenhouse', 'psiquantum'), b('Lightmatter', 'greenhouse', 'lightmatter'),
  // Y Combinator-backed hardware companies (alongside Relativity, Astranis, Oklo, Gecko Robotics, Heart Aerospace and Regent above)
  b('Boom Supersonic', 'ashby', 'boom'), b('Helion', 'ashby', 'helion'), b('Astro Mechanica', 'ashby', 'astro-mechanica'), b('Charge Robotics', 'ashby', 'charge-robotics'),
  b('Albedo', 'greenhouse', 'albedo'), b('Momentus', 'greenhouse', 'momentus'), b('Pyka', 'lever', 'pyka'), b('Mashgin', 'lever', 'mashgin'),
  // Other venture-backed hardware startups of some size
  b('Hadrian', 'ashby', 'hadrian-automation'), b('Base Power', 'ashby', 'base-power'), b('Bedrock Robotics', 'ashby', 'bedrock-robotics'), b('Dyna Robotics', 'ashby', 'dyna-robotics'),
  b('Standard Bots', 'ashby', 'standardbots'), b('Serve Robotics', 'ashby', 'serverobotics'), b('Reflect Orbital', 'ashby', 'reflect-orbital'), b('Periodic Labs', 'ashby', 'periodic-labs'),
  b('BRINC', 'ashby', 'brinc'), b('ICON', 'ashby', 'icon'), b('Slate Auto', 'ashby', 'slate'), b('Carbon Robotics', 'ashby', 'carbon-robotics'),
  b('Chaos Industries', 'greenhouse', 'chaosindustries'), b('Divergent', 'greenhouse', 'divergent'), b('Electra', 'greenhouse', 'electraaero'), b('Epirus', 'greenhouse', 'epirus'),
  b('Fervo Energy', 'greenhouse', 'fervoenergy'), b('Muon Space', 'greenhouse', 'muonspace'), b('Spire', 'greenhouse', 'spire'), b('Diligent Robotics', 'greenhouse', 'diligentrobotics'),
  b('Whisper Aero', 'greenhouse', 'whisperaero'), b('Group14', 'greenhouse', 'group14'), b('Hermeus', 'lever', 'hermeus'), b('Merlin Labs', 'lever', 'merlinlabs'),
  b('Ambi Robotics', 'lever', 'ambirobotics'),
  // Canadian employers
  b('Bombardier', 'successfactors', 'jobs.bombardier.com'), b('Ontario Power Generation', 'successfactors', 'jobs.opg.com'), b('Hatch', 'successfactors', 'jobs.hatch.com'),
  b('Celestica', 'successfactors', 'careers.celestica.com'), b('ATS Automation', 'successfactors', 'jobs.atsautomation.com'), b('Aecon', 'successfactors', 'jobs.aecon.com'),
  b('Kinectrics', 'successfactors', 'careers.kinectrics.com'), b('L3Harris', 'successfactors', 'jobs.l3harris.com'), b('Magellan Aerospace', 'successfactors', 'careers.magellan.aero'),
  b('PCL Construction', 'successfactors', 'careers.pcl.com'), b('Woodbridge', 'successfactors', 'jobs.woodbridgegroup.com'), b('Dana', 'successfactors', 'jobs.dana.com'),
  b('Nutrien', 'successfactors', 'jobs.nutrien.com'), b('Teck', 'successfactors', 'jobs.teck.com'),
  b('MDA Space', 'ukg', 'recruiting.ultipro.ca/MAC5000MCDW/JobBoard/664818ff-3594-4bec-9f30-3394e59e19f3'), b('Wajax', 'ukg', 'recruiting.ultipro.ca/WAJ5000/JobBoard/6ad8af81-3d19-6c66-9749-fa640267ce98'),
  b('NFI Group (New Flyer)', 'workable', 'nfi-group-inc'), b('Avidbots', 'bamboohr', 'avidbots', false), b('Miovision', 'ashby', 'miovision', false),
  b('Bruce Power', 'workday', 'brucepower|wd3|BrucePower'), b('Multimatic', 'workday', 'multimatic|wd10|MMEC'), b('BlackBerry', 'workday', 'bb|wd3|BlackBerry'),
  b('Enbridge', 'workday', 'enbridge|wd3|enbridge_careers'), b('TC Energy', 'workday', 'tcenergy|wd3|CAREER_SITE_TC'), b('Zebra Technologies', 'workday', 'zebra|wd501|Zebra_careers'),
  b('Canadian Natural Resources', 'oracle', 'ehaa.fa.ca2.oraclecloud.com|CNRL-Professional'), b('Samuel, Son & Co.', 'oracle', 'ebct.fa.us2.oraclecloud.com|CX_3002'),
  // More Canadian employers, each read live through the app's own readers on 2026-11-15
  b('AtkinsRéalis', 'workday', 'slihrms|wd3|Careers'), b('Canadian Solar', 'workday', 'canadiansolar|wd5|Canadiansolar'),
  b('Mitel', 'workday', 'mitel|wd3|MitelCareers'), b('Nordion (Sotera Health)', 'workday', 'soterahealth|wd501|External'),
  b('Sanofi', 'workday', 'sanofi|wd3|SanofiCareers'), b('Stelco', 'workday', 'stelco|wd3|Stelco'), b('ABB', 'workday', 'abb|wd3|External_Career_Page'),
  b('Canadian Tire', 'workday', 'canadiantirecorporation|wd3|Enterprise_External_Careers_Site'), b('Lumentum', 'workday', 'lumentum|wd5|LITE'),
  b('Hydro Ottawa', 'workday', 'hydroottawa|wd3|hydro_ottawa_careersite'), b('Airbus', 'workday', 'ag|wd3|Airbus'),
  b('Air Liquide', 'workday', 'airliquidehr|wd3|AirLiquideExternalCareer'), b('Northland Power', 'workday', 'northlandpower|wd3|ExternalCS'),
  b('Capital Power', 'workday', 'capitalpower|wd10|External'), b('Cenovus', 'workday', 'cenovus|wd3|Careers'), b('ENMAX', 'workday', 'enmax|wd3|EnmaxCareers'),
  b('Finning', 'workday', 'finning|wd3|External'), b('Hitachi', 'workday', 'hitachi|wd1|Hitachi'), b('Keyera', 'workday', 'keyera|wd10|Keyera_Careers'),
  b('Ledcor', 'workday', 'ledcor|wd3|Ledcor_External'), b('Rolls-Royce', 'workday', 'rollsroyce|wd3|Professional'), b('Rolls-Royce', 'workday', 'rollsroyce|wd3|Intern_Graduate'),
  b('Unilever', 'workday', 'unilever|wd3|unilever_early_careers'), b('GSK', 'workday', 'gsk|wd5|GSKCareers'),
  b('AstraZeneca', 'workday', 'astrazeneca|wd3|Emerging-Talent'),
  b('STEMCELL Technologies', 'workday', 'stemcell|wd3|External_Careers'), b('Suncor', 'workday', 'suncor|wd1|Suncor_External'),
  b('Thales', 'workday', 'thales|wd3|Careers'), b('Apotex', 'successfactors', 'careers.apotex.com'), b('BWXT', 'successfactors', 'careers.bwxt.com'),
  b('Hydro One', 'successfactors', 'jobs.hydroone.com'), b('Leonardo DRS', 'successfactors', 'careers.leonardodrs.com'),
  b('Toronto Hydro', 'successfactors', 'jobs.torontohydro.com'), b('Westinghouse', 'successfactors', 'careers.westinghousenuclear.com'),
  b('Canfor', 'successfactors', 'jobs.canfor.com'), b('FortisBC', 'successfactors', 'careers.fortisbc.com'),
  b('Gibson Energy', 'successfactors', 'careers.gibsonenergy.com'), b('IMP Aerospace', 'successfactors', 'careers.impgroup.com'),
  b('Inter Pipeline', 'successfactors', 'iplcareers.jobs.hr.cloud.sap'), b('NOVA Chemicals', 'successfactors', 'jobs.novachem.com'),
  b('Pembina', 'successfactors', 'careers.pembina.com'), b('Domtar', 'successfactors', 'jobs.domtar.com'), b('Rogers', 'successfactors', 'jobs.rogers.com'),
  b('SaskPower', 'successfactors', 'jobs.saskpower.com'), b('Telus', 'successfactors', 'careers.telus.com'), b('TransAlta', 'successfactors', 'jobs.transalta.com'),
  b('Baylis Medical', 'ukg', 'recruiting.ultipro.ca/BAY5002BAYM/JobBoard/15d9dd2e-ab9a-4fd7-a9f6-b561f2b3f3c5', false),
  b('Cummins', 'oracle', 'fa-espx-saasfaprod1.fa.ocs.oraclecloud.com|CX_1'), b('GHD', 'oracle', 'ejov.fa.ca2.oraclecloud.com|CX'),
  b('Metrolinx', 'oracle', 'ehtc.fa.ca2.oraclecloud.com|CX_1'), b('Linamar (Skyjack)', 'oracle', 'fa-epmd-saasfaprod1.fa.ocs.oraclecloud.com|CX_3001'),
  b('Seaspan', 'oracle', 'hckz.fa.us2.oraclecloud.com|CX_1'), b('StandardAero', 'oracle', 'cva.fa.us1.oraclecloud.com|CX_3'),
  b('Enwave', 'bamboohr', 'enwave', false), b('Giatec', 'bamboohr', 'giatecscientific', false), b('Mission Control', 'bamboohr', 'mcss', false),
  b('Pleora', 'bamboohr', 'pleora', false), b('Profound Medical', 'bamboohr', 'profoundmedical', false), b('Ranovus', 'bamboohr', 'ranovus', false),
  b('Syntronic', 'lever', 'syntronic', false), b('Telesat', 'lever', 'telesat'),
  // Formula 1 teams
  { ...b('Red Bull Racing', 'oracle', 'iagtme.fa.ocs.oraclecloud.com|CX_2'), queries: ['intern', 'placement', 'student', 'undergraduate'] },
  { ...b('Racing Bulls', 'smartrecruiters', 'RedBull'), countries: ['gb', 'it'], queries: ['intern', 'placement', 'student'], titleFilter: '^VCARB F1 Team' },
  b('Cadillac F1', 'workable', 'cadillacf1team'),
  { ...b('Ferrari', 'successfactors', 'jobs.ferrari.com'), defaultLocation: 'Maranello, Italy' },
  b('Aston Martin F1', 'pinpoint', 'astonmartinf1')
]

/**
 * Extra employers for friends outside mechanical/hardware, by field family. Each board was read live through the app's
 * own readers (scripts/check-boards.ts) on 2026-12-04. The hardware family keeps using BOARDS alone.
 */
export const FIELD_BOARDS: Partial<Record<FieldFamily, Board[]>> = {
  software: [
    // Ashby
    b('Wealthsimple', 'ashby', 'wealthsimple'), b('Cohere', 'ashby', 'cohere'), b('1Password', 'ashby', '1password'), b('Notion', 'ashby', 'notion'),
    b('Ramp', 'ashby', 'ramp'), b('Sentry', 'ashby', 'sentry'), b('Snowflake', 'ashby', 'snowflake'), b('Hopper', 'ashby', 'hopper'),
    b('Lightspeed', 'ashby', 'lightspeedhq'), b('Benevity', 'ashby', 'benevity'), b('Trulioo', 'ashby', 'trulioo'), b('KOHO', 'ashby', 'koho'),
    // Greenhouse
    b('Faire', 'greenhouse', 'faire'), b('Databricks', 'greenhouse', 'databricks'), b('Stripe', 'greenhouse', 'stripe'), b('Datadog', 'greenhouse', 'datadog'),
    b('Figma', 'greenhouse', 'figma'), b('Cloudflare', 'greenhouse', 'cloudflare'), b('MongoDB', 'greenhouse', 'mongodb'), b('Okta', 'greenhouse', 'okta'),
    b('Twilio', 'greenhouse', 'twilio'), b('Reddit', 'greenhouse', 'reddit'), b('Pinterest', 'greenhouse', 'pinterest'), b('Airbnb', 'greenhouse', 'airbnb'),
    b('Lyft', 'greenhouse', 'lyft'), b('Dropbox', 'greenhouse', 'dropbox'), b('GitLab', 'greenhouse', 'gitlab'), b('Elastic', 'greenhouse', 'elastic'),
    b('Instacart', 'greenhouse', 'instacart'), b('Roblox', 'greenhouse', 'roblox'), b('Duolingo', 'greenhouse', 'duolingo'), b('Asana', 'greenhouse', 'asana'),
    b('Scale AI', 'greenhouse', 'scaleai'), b('D2L', 'greenhouse', 'd2l', false), b('Hootsuite', 'greenhouse', 'hootsuite', false),
    // Lever
    b('Wattpad', 'lever', 'wattpad', false), b('Wave', 'lever', 'waveapps', false)
  ],
  civil: [
    b('AECOM', 'smartrecruiters', 'AECOM2'), b('Kiewit', 'successfactors', 'kiewitcareers.kiewit.com'), b('Black & Veatch', 'successfactors', 'careers.bv.com'),
    b('EllisDon', 'workday', 'ellisdon|wd3|Ellis-Don', false), b('Parsons', 'workday', 'parsons|wd5|Search'), b('KBR', 'workday', 'kbr|wd5|KBR_Careers')
  ],
  business: [
    // Canadian banks, insurers and professional firms
    b('TD', 'workday', 'td|wd3|TD_Bank_Careers'), b('BMO', 'workday', 'bmo|wd3|External'), b('CIBC', 'workday', 'cibc|wd3|search'), b('CIBC', 'workday', 'cibc|wd3|campus'),
    b('Manulife', 'workday', 'manulife|wd3|MFCJH_Jobs'), b('RBC', 'workday', 'rbc|wd3|RBCGlobal1'), b('RBC', 'workday', 'rbc|wd3|RBCEARLYTALENT1'),
    b('Sun Life', 'workday', 'sunlife|wd3|Campus'), b('Sun Life', 'workday', 'sunlife|wd3|Experienced-Jobs'), b('Scotiabank', 'successfactors', 'jobs.scotiabank.com'),
    b('Desjardins', 'workday', 'desjardins|wd10|desjardins'), b('PwC', 'workday', 'pwc|wd3|Global_Experienced_Careers'), b('Accenture', 'workday', 'accenture|wd103|AccentureCareers'),
    b('Marsh McLennan', 'workday', 'mmc|wd1|MMC'),
    // US banks, asset managers, exchanges and payments
    b('JPMorgan Chase', 'oracle', 'jpmc.fa.oraclecloud.com|CX_1001'), b('Goldman Sachs', 'oracle', 'hdpc.fa.us2.oraclecloud.com|LateralHiring'),
    b('BlackRock', 'workday', 'blackrock|wd1|BlackRock_Professional'), b('Morgan Stanley', 'workday', 'ms|wd5|External'), b('Citi', 'workday', 'citi|wd5|2'),
    b('Capital One', 'workday', 'capitalone|wd12|Capital_One'), b('Mastercard', 'workday', 'mastercard|wd1|CorporateCareers'), b('Visa', 'workday', 'visa|wd5|visa'),
    b('State Street', 'workday', 'statestreet|wd1|Global'), b('S&P Global', 'workday', 'spgi|wd5|SPGI_Careers'), b('Nasdaq', 'workday', 'nasdaq|wd1|Global_External_Site'),
    b('Coinbase', 'greenhouse', 'coinbase'), b('Robinhood', 'greenhouse', 'robinhood'), b('Brex', 'greenhouse', 'brex'),
    b('IMC Trading', 'greenhouse', 'imc'), b('Point72', 'greenhouse', 'point72'), b('Virtu Financial', 'greenhouse', 'virtu'),
    // Consumer and real estate employers with business internships
    b('Procter & Gamble', 'workday', 'pg|wd5|1000'), b('Coca-Cola', 'workday', 'coke|wd1|coca-cola-careers'), b('JLL', 'workday', 'jll|wd1|jllcareers')
  ]
}
