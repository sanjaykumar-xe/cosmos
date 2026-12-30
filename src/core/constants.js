// Astronomical constants, orbital elements, and static catalog definitions
export const AU=1.495978707e11, LY=9.4607e15, MPC=3.0857e22, RSUN=6.957e8, DEG=Math.PI/180, C_LIGHT=299792458;

export const TEX_SRC={Earth:'Earth.jpg',EarthB:'EarthB.png',EarthN:'EarthN.jpg',EarthR:'EarthR.jpg',EarthH:'EarthH.jpg',Moon:'Moon.jpg',Jupiter:'Jupiter.jpg',Saturn:'Saturn.jpg',Mars:'Mars.jpg',Mercury:'Mercury.jpg',Uranus:'Uranus.jpg',Neptune:'Neptune.jpg',Pluto:'Pluto.jpg'};

export const EL={
 Mercury:[.38709927,.20563593,7.005,252.2503,77.4578,48.3308,149472.674],
 Venus:[.72333566,.00677672,3.3947,181.9791,131.6025,76.6798,58517.815],
 Earth:[1.00000261,.01671123,0,100.4646,102.9377,0,35999.372],
 Mars:[1.52371,.0933941,1.8497,-4.5534,-23.9436,49.5595,19140.303],
 Jupiter:[5.202887,.0483862,1.3044,34.3964,14.7285,100.4739,3034.746],
 Saturn:[9.536676,.0538618,2.486,49.9542,92.5989,113.6624,1222.494],
 Uranus:[19.18916,.047257,.7726,313.2381,170.9543,74.0169,428.482],
 Neptune:[30.06992,.00859,1.77,-55.12,44.9648,131.7842,218.459],
 Pluto:[39.48212,.24883,17.14,238.929,224.069,110.304,145.208],
 Ceres:[2.7675,.0758,10.593,249.8,153.9,80.3,7825],
 Haumea:[43.116,.1948,28.21,210.2,1.17,122.17,127.2],
 Makemake:[45.43,.161,29.0,174.4,14.4,79.6,117.6],
 Eris:[67.864,.436,44.04,32.55,187.55,35.95,64.4],
 Halley:[17.834,.96714,162.26,236.35,169.75,58.42,478.0],
 'Encke':[2.215,.848,11.78,160.0,161.1,334.6,10920],
 'Hale–Bopp':[186,.995,89.4,213.4,53.0,282.5,14.2],
 'NEOWISE':[358,.99918,128.9,0.3,98.3,61.0,5.3]
};

export const PDATA=[
 {name:'Mercury',radius:2.4397e6,type:0,res:2048,c:[[.34,.31,.29],[.64,.6,.55],[0,0,0]],seed:4,bump:1.5,tilt:.03,spin:1407.6,col:0x9c8f85,
  facts:[['Radius','2,439.7 km'],['Orbit','0.387 AU · 88 days'],['Day (solar)','176 Earth days'],['Surface temp','−173 to 427 °C'],['Moons','0']],desc:'Smallest planet. Its oversized iron core is about 85% of its radius.'},
 {name:'Venus',radius:6.0518e6,type:3,c:[[.74,.55,.28],[.96,.86,.62],[0,0,0]],seed:2,tilt:2.6,spin:-5832,atm:[[1,.82,.5],.07,.85],col:0xe8c27a,
  facts:[['Radius','6,051.8 km'],['Orbit','0.723 AU · 225 days'],['Rotation','243 days, retrograde'],['Surface temp','≈464 °C'],['Pressure','92 bar'],['Moons','0']],desc:'A runaway greenhouse wrapped in sulfuric-acid clouds; the hottest planet.'},
 {name:'Earth',radius:6.371e6,type:1,earth:true,seed:11,bump:2,tilt:23.44,spin:23.93,atm:[[.32,.6,1],.08,1.05],col:0x4a90ff,
  facts:[['Radius','6,371 km'],['Orbit','1 AU · 365.25 days'],['Mass','5.97×10²⁴ kg'],['Mean temp','15 °C'],['Atmosphere','78% N₂, 21% O₂'],['Moons','1']],desc:'The only world known to host life. Oceans cover 71% of its surface. City lights glow on the night side.'},
 {name:'Mars',radius:3.3895e6,type:2,seed:5,bump:1.5,tilt:25.2,spin:24.62,atm:[[1,.62,.44],.045,.6],col:0xd9663a,
  facts:[['Radius','3,389.5 km'],['Orbit','1.524 AU · 687 days'],['Day','24 h 37 m'],['Mean temp','−63 °C'],['Highest peak','Olympus Mons, 21.9 km'],['Moons','2']],desc:'A cold desert with polar caps and the Valles Marineris canyon system, 4,000 km long.'},
 {name:'Jupiter',radius:6.9911e7,type:4,c:[[.66,.52,.4],[.93,.88,.79],[.76,.5,.33]],seed:1,tilt:3.1,spin:9.93,atm:[[.85,.78,.68],.03,.5],col:0xd8b08c,
  facts:[['Radius','69,911 km'],['Orbit','5.2 AU · 11.86 yr'],['Mass','318 Earths'],['Day','9 h 56 m'],['Great Red Spot','wider than Earth'],['Moons','115 (NASA, 2026)']],desc:'More than twice as massive as all the other planets combined.'},
 {name:'Saturn',radius:5.8232e7,type:4,c:[[.74,.62,.42],[.93,.84,.63],[.84,.72,.5]],seed:6,tilt:26.7,spin:10.7,rings:true,atm:[[.95,.85,.62],.03,.45],col:0xe6cf98,
  facts:[['Radius','58,232 km'],['Orbit','9.54 AU · 29.4 yr'],['Density','0.69 g/cm³'],['Rings','mostly water ice'],['Cassini Division','≈4,700 km wide'],['Moons','293 (NASA, 2026)']],desc:'Its main rings span some 280,000 km yet are typically only tens of metres thick.'},
 {name:'Uranus',radius:2.5362e7,type:5,c:[[.55,.8,.84],[.69,.89,.9],[.5,.7,.8]],seed:3,tilt:97.8,spin:-17.24,iceRings:'uranus',atm:[[.6,.9,.95],.04,.55],col:0x93dfe6,
  facts:[['Radius','25,362 km'],['Orbit','19.2 AU · 84 yr'],['Axial tilt','97.8°'],['Cloud temp','≈ −197 °C'],['Rings','13 narrow rings'],['Moons','29 (NASA, 2026)']],desc:'An ice giant tipped on its side, circled by 13 narrow, dark rings; each pole gets decades of sunlight and darkness.'},
 {name:'Neptune',radius:2.4622e7,type:5,c:[[.18,.34,.78],[.34,.55,.93],[.07,.13,.4]],seed:8,tilt:28.3,spin:16.1,iceRings:'neptune',atm:[[.35,.55,1],.045,.7],col:0x4c74e8,
  facts:[['Radius','24,622 km'],['Orbit','30.1 AU · 165 yr'],['Winds','up to 2,100 km/h'],['Discovered','1846, by prediction'],['Rings','5 faint rings & Adams arcs'],['Moons','16 (NASA, 2026)']],desc:'The windiest planet, surrounded by faint dusty rings and arcs; found from the gravitational tugs it exerts on Uranus.'},
 {name:'Pluto',radius:1.1883e6,type:9,res:1024,c:[[.55,.4,.3],[.78,.68,.56],[.95,.92,.85]],seed:9,bump:1,tilt:120,spin:-153.3,col:0xc9ad90,dwarf:true,
  facts:[['Radius','1,188 km'],['Orbit','39.5 AU · 248 yr'],['Class','Dwarf planet (2006)'],['Moons','5']],desc:'Visited by New Horizons in 2015, revealing nitrogen-ice plains shaped like a heart.'},
 {name:'Ceres',radius:4.697e5,type:0,res:1024,c:[[.24,.23,.22],[.54,.52,.49],[0,0,0]],seed:14,bump:1.2,tilt:4,spin:9.07,col:0x8e8a82,dwarf:true,
  facts:[['Radius','470 km'],['Orbit','2.77 AU · 4.6 yr'],['Location','Asteroid Belt'],['Explored by','Dawn (2015–2018)'],['Moons','0']],desc:'The largest body in the Asteroid Belt and the only dwarf planet in the inner Solar System.'},
 {name:'Haumea',radius:7.8e5,type:7,res:1024,c:[[.78,.79,.82],[.62,.6,.58],[.46,.38,.34]],seed:16,bump:.8,tilt:126,spin:3.92,stretch:[1.35,.68,1.03],col:0xbfc5cf,dwarf:true,
  facts:[['Mean radius','≈780 km (triaxial)'],['Orbit','43.1 AU · 283 yr'],['Day','3 h 55 m (fastest large body)'],['Notable','Has a ring & 2 moons']],desc:'Spins so rapidly it is stretched into a flattened egg shape, with crystalline water ice across its surface.'},
 {name:'Makemake',radius:7.15e5,type:9,res:1024,c:[[.52,.3,.2],[.74,.52,.36],[.86,.7,.56]],seed:18,bump:.8,tilt:0,spin:22.8,col:0xc28662,dwarf:true,
  facts:[['Radius','≈715 km'],['Orbit','45.4 AU · 306 yr'],['Surface','methane & ethane ices'],['Moons','1 (MK2)']],desc:'A bright, reddish Kuiper Belt dwarf planet discovered in 2005 and one of the largest known trans-Neptunian worlds.'},
 {name:'Eris',radius:1.163e6,type:7,res:1024,c:[[.76,.75,.74],[.62,.62,.64],[.5,.49,.52]],seed:19,bump:.9,tilt:0,spin:25.9,col:0xd5d8e0,dwarf:true,
  facts:[['Radius','1,163 km'],['Orbit','67.9 AU · 559 yr'],['Inclination','44°'],['Moons','1 (Dysnomia)']],desc:'Slightly more massive than Pluto; its 2005 discovery sparked the IAU redefinition of “planet”.'}
];

export const CLASSES=[ // class, weight, colour, temp, mass, radius(Rsun), lum, px
 ['O',.012,[.62,.72,1],'30,000–50,000 K',25,9,90000,5.2],['B',.05,[.7,.8,1],'10,000–30,000 K',7,4,800,4.3],['A',.09,[.84,.89,1],'7,500–10,000 K',2.2,1.9,20,3.6],
 ['F',.11,[1,.97,.93],'6,000–7,500 K',1.35,1.35,3,3],['G',.13,[1,.91,.7],'5,200–6,000 K',1,1,1,2.7],['K',.2,[1,.76,.47],'3,700–5,200 K',.7,.75,.3,2.3],['M',.408,[1,.55,.36],'2,400–3,700 K',.25,.35,.02,1.8]];

export const EXTRA={"Mercury": ["3.7", "4.3", "Mariner 10, MESSENGER, BepiColombo"], "Venus": ["8.9", "10.4", "Venera, Magellan, Akatsuki"], "Earth": ["9.8", "11.2", "Home of every crewed spacecraft launch"], "Mars": ["3.7", "5.0", "Viking, Curiosity, Perseverance"], "Jupiter": ["24.8", "59.5", "Galileo, Juno, Europa Clipper, JUICE"], "Saturn": ["10.4", "35.5", "Pioneer 11, Voyager, Cassini–Huygens"], "Uranus": ["8.7", "21.3", "Voyager 2"], "Neptune": ["11.2", "23.5", "Voyager 2"], "Pluto": ["0.62", "1.2", "New Horizons"]};

export const CONSTELLATIONS=[
 ['Orion',[['Betelgeuse','Bellatrix'],['Betelgeuse','Alnitak'],['Bellatrix','Mintaka'],['Alnitak','Alnilam'],['Alnilam','Mintaka'],['Alnitak','Saiph'],['Mintaka','Rigel'],['Saiph','Rigel'],['Betelgeuse','Meissa'],['Bellatrix','Meissa']]],
 ['Ursa Major',[['Dubhe','Merak'],['Merak','Phecda'],['Phecda','Megrez'],['Megrez','Dubhe'],['Megrez','Alioth'],['Alioth','Mizar'],['Mizar','Alkaid']]],
 ['Ursa Minor',[['Polaris','Yildun'],['Yildun','Pherkad'],['Pherkad','Kochab']]],
 ['Cassiopeia',[['Caph','Schedar'],['Schedar','Cih'],['Cih','Ruchbah'],['Ruchbah','Segin']]],
 ['Cygnus',[['Deneb','Sadr'],['Sadr','Albireo'],['Sadr','Fawaris'],['Sadr','Aljanah']]],
 ['Scorpius',[['Acrab','Dschubba'],['Dschubba','Antares'],['Antares','Larawag'],['Larawag','Sargas'],['Sargas','Shaula']]],
 ['Crux',[['Acrux','Gacrux'],['Mimosa','Imai']]],
 ['Leo',[['Regulus','Algieba'],['Algieba','Adhafera'],['Adhafera','Rasalas'],['Algieba','Zosma'],['Zosma','Denebola'],['Denebola','Chertan'],['Chertan','Zosma'],['Chertan','Regulus']]],
 ['Taurus',[['Elnath','Ain'],['Ain','Prima Hyadum'],['Prima Hyadum','Aldebaran'],['Aldebaran','Tianguan'],['Ain','Alcyone']]],
 ['Gemini',[['Castor','Pollux'],['Pollux','Wasat'],['Wasat','Alhena'],['Castor','Mebsuta'],['Mebsuta','Tejat'],['Tejat','Propus']]],
 ['Pegasus',[['Alpheratz','Scheat'],['Scheat','Markab'],['Markab','Algenib'],['Algenib','Alpheratz'],['Markab','Enif']]],
 ['Lyra',[['Vega','Sheliak'],['Sheliak','Sulafat'],['Sulafat','Vega']]],
 ['Aquila',[['Tarazed','Altair'],['Altair','Alshain']]],
 ['Canis Major',[['Sirius','Mirzam'],['Sirius','Wezen'],['Wezen','Adhara'],['Wezen','Aludra'],['Adhara','Furud']]],
 ['Perseus',[['Miram','Mirfak'],['Mirfak','Algol'],['Mirfak','Menkib']]],
 ['Andromeda',[['Alpheratz','Mirach'],['Mirach','Almach']]],
 ['Auriga',[['Capella','Menkalinan'],['Menkalinan','Mahasim'],['Mahasim','Elnath'],['Elnath','Hassaleh'],['Hassaleh','Capella']]],
 ['Boötes',[['Arcturus','Muphrid'],['Arcturus','Izar'],['Izar','Nekkar'],['Nekkar','Seginus'],['Seginus','Arcturus']]]
];

export const RATES=[[-31557600,'−1 yr/s'],[-2592000,'−30 d/s'],[-86400,'−1 d/s'],[-3600,'−1 h/s'],[0,'paused'],[1,'real time'],[60,'1 min/s'],[3600,'1 h/s'],[86400,'1 d/s'],[864000,'10 d/s'],[2592000,'30 d/s'],[31557600,'1 yr/s'],[315576000,'10 yr/s']];

export const JUMPS=[['Earth','Earth'],['ISS (Earth orbit)','ISS'],['Saturn’s rings','Saturn'],['Sun surface','Sun',9.4],['Inner Solar System','Sun',12],['Whole Solar System','Sun',13.3],['Voyager 1','Voyager 1'],['Oort Cloud','Sun',16],['Stellar neighbourhood','Sun',17.6],['Black hole','Sagittarius A* (Gargantua view)'],['Milky Way','Milky Way'],['Local Group','Milky Way',22.75],['Virgo Cluster','Virgo Cluster'],['Cosmic Web','Cosmic Web'],['Observable Universe','Observable Universe']];

export const REGIMES=[[7.8,'Planetary'],[9.5,'Planet & moon system'],[11,'Stellar surface & inner space'],[13.8,'Solar System'],[16.3,'Outer Solar System · Oort'],[19.3,'Interstellar space'],[21.7,'Galaxy'],[23,'Local Group'],[24.4,'Clusters & superclusters'],[26.2,'Cosmic web'],[99,'Observable universe']];

