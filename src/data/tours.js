import { RSUN, LY } from '../core/constants.js';

export const TOURS=[
 {id:'grand',name:'Grand Tour',desc:'Everything from Earth to the horizon',dwell:6.5,stops:[
  ['Earth'],['ISS'],['Moon'],['Mercury'],['Venus'],['Mars'],['Ceres'],['Jupiter'],['Io'],['Europa'],['Saturn'],['Titan'],['Uranus'],['Neptune'],['Triton'],['Pluto'],['Haumea'],['Makemake'],['Eris'],['Voyager 1'],['Sun',9.45],['Sun',13.3],['Alpha Centauri'],['M8 – Lagoon Nebula'],['M13 – Great Hercules Cluster'],['Pillars of Creation'],['Orion Nebula'],['Crab Pulsar'],['Sagittarius A* (Gargantua view)'],['Milky Way'],['Andromeda (M31)'],['Virgo Cluster'],['Cosmic Web'],['Observable Universe']]},
 {id:'planets',name:'Planets Tour',desc:'Sun & all 8 planets in order',dwell:6.5,stops:[
  ['Sun',9.45],['Mercury'],['Venus'],['Earth'],['Mars'],['Jupiter'],['Saturn'],['Uranus'],['Neptune'],['Sun',13.3]]},
 {id:'dwarfs',name:'Dwarf Planets',desc:'Ceres & the distant Kuiper worlds',dwell:6.5,stops:[
  ['Ceres'],['Pluto'],['Haumea'],['Makemake'],['Eris']]},
 {id:'moons',name:'Moons Tour',desc:'Volcanic, icy & ringed-world moons',dwell:6.5,stops:[
  ['Moon'],['Phobos'],['Io'],['Europa'],['Ganymede'],['Enceladus'],['Titan'],['Iapetus'],['Triton'],['Charon']]},
 {id:'craft',name:'Spacecraft',desc:'ISS, JWST & the interstellar Voyagers',dwell:7,stops:[
  ['ISS'],['JWST'],['Voyager 1'],['Voyager 2']]},
 {id:'deep',name:'Deep Space',desc:'Stars, nebulae, pulsars & black holes',dwell:7,stops:[
  ['Alpha Centauri'],['Sirius'],['Betelgeuse'],['M8 – Lagoon Nebula'],['M13 – Great Hercules Cluster'],['Pillars of Creation'],['Orion Nebula'],['Ring Nebula'],['Crab Nebula'],['Crab Pulsar'],['Cygnus X-1'],['Sagittarius A* (Gargantua view)']]},
 {id:'galaxies',name:'Galaxies & Web',desc:'Local Group to the Cosmic Web',dwell:7,stops:[
  ['Milky Way'],['Large Magellanic Cloud'],['Andromeda (M31)'],['Triangulum (M33)'],['Sombrero (M104)'],['Virgo Cluster'],['M87* black hole'],['Cosmic Web'],['Observable Universe']]}
];

export const CMP_PRESETS=[
 {id:'rocky',label:'Rocky Worlds',unit:'km',scale:1e3,note:'Inner planets, Moon, and dwarf planets shown to true diameter ratio.',items:[
  ['Pluto',1188,'#c9ad90'],['Moon',1737,'#b5b3ad'],['Mercury',2440,'#9e938a'],['Mars',3390,'#d96b3e'],['Venus',6052,'#e5c17d'],['Earth',6371,'#4a90ff']]},
 {id:'giants',label:'Gas & Ice Giants',unit:'km',scale:1e3,note:'Earth included on the left for scale — Jupiter is 11× wider than Earth.',items:[
  ['Earth',6371,'#4a90ff'],['Neptune',24622,'#4c74e8'],['Uranus',25362,'#8adbe3','ice'],['Saturn',58232,'#e6cf98','ring'],['Jupiter',69911,'#d8b08c']]},
 {id:'sun',label:'Sun vs Planets',unit:'km',scale:1e3,note:'The Sun holds 99.86% of the Solar System’s mass and is 109× Earth’s diameter.',items:[
  ['Earth',6371,'#4a90ff'],['Neptune',24622,'#4c74e8'],['Saturn',58232,'#e6cf98','ring'],['Jupiter',69911,'#d8b08c'],['Sun',696000,'#ffb347','star']]},
 {id:'stars',label:'Famous Stars',unit:'R☉',scale:RSUN,note:'From red dwarfs to red supergiants — Betelgeuse would engulf Mars’s orbit.',items:[
  ['Sun',1,'#ffb347','star'],['Sirius',1.71,'#cbd8ff','star'],['Vega',2.4,'#dbe6ff','star'],['Arcturus',25,'#ffb45e','star'],['Rigel',78,'#b4c8ff','star'],['Antares',680,'#ff6a3a','star'],['Betelgeuse',760,'#ff7038','star']]},
 {id:'galaxies',label:'Galaxies',unit:'ly',scale:LY,note:'Approximate visible disk diameters across the Local Group & beyond.',items:[
  ['SMC',9500,'#9ab0ff','gal'],['LMC',16000,'#9ab0ff','gal'],['Triangulum',30000,'#a6baff','gal'],['Milky Way',52000,'#ffd8a8','gal'],['Andromeda',76000,'#ffe1b8','gal']]}
];
