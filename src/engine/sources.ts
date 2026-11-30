/**
 * Every claim in the knowledge base points at one of these.
 * Grade: A = manufacturer instruction, clinical reference or peer-reviewed study;
 *        B = coach / skate-shop guidance or a direct ski-boot-fitting analogue;
 *        C = forum report or reasoning from mechanics.
 */
export interface Source {
  key: string
  title: string
  url: string
  grade: 'A' | 'B' | 'C'
}

const S = (key: string, title: string, url: string, grade: Source['grade']): Source => ({ key, title, url, grade })

export const SOURCES: Record<string, Source> = Object.fromEntries(
  [
    S('BONT-ECL', 'Bont: Eclipse inline speed skates (2026)', 'https://bont.com/blogs/new-skate-products/eclipse-inline-speed-skates', 'A'),
    S('BONT-SIZE', 'Bont: size chart, Eclipse boot', 'https://bont.com/pages/bont-size-chart-eclipse-boot', 'A'),
    S('BONT-MOUNT', 'Bont: frame length and mounting guide', 'https://bont.com/blogs/skate-news/inline-speed-skate-frame-length-mounting-guide', 'A'),
    S('BONT-MAN', 'Bont: inline mounting and warranty manual', 'https://cdn.shopify.com/s/files/1/0048/6242/files/Warranty_Mounting_Instructions_2020_16pp.pdf', 'A'),
    S('BONT-HM', 'Bont: heat molding', 'https://bont.com/pages/heat-molding', 'A'),
    S('BONT-FAQ', 'Bont: FAQs', 'https://bont.com/pages/bont-faqs', 'A'),
    S('BONT-RJ', 'Bont: Rip Jaws boot stretching tool', 'https://bont.com/blogs/new-skate-products/rip-jaws-boot-stretching-tool', 'A'),
    S('BONT-WTY', 'Bont: warranty and returns', 'https://bont.com/pages/return-policy', 'A'),
    S('IW-HM', 'Inline Warehouse: Bont heat-molding instructions', 'https://www.inlinewarehouse.com/fitlc/skates/bont-heat-molding.html', 'B'),
    S('PS-FIT', 'Powerslide: helping to solve fitting problems', 'https://cdn.shopify.com/s/files/1/0481/1119/0176/files/POWERSLIDE_Helpingtosolvefittingproblems.pdf', 'B'),
    S('PS-RACE', 'Powerslide: racing fitting tips and tricks', 'https://cdn.shopify.com/s/files/1/0481/1119/0176/files/1_3_Racing_fitting_tips_and_tricks.pdf', 'B'),
    S('PS-FRAME', 'Powerslide: frame guide', 'https://cdn.shopify.com/s/files/1/0481/1119/0176/files/2_2_Frame_Guide.pdf', 'B'),
    S('NETT', 'Nettracing: inline speed frame alignment', 'https://www.nettracing.com/inline-speed-skate-frame-alignment-instructions.htm', 'B'),
    S('ILW-FRAME', 'Inline Warehouse: lateral frame adjustment', 'https://www.inlinewarehouse.com/fitlc/frames/lateral-frame-adjustment.html', 'B'),
    S('BEGG-LINE', 'Inline Planet (Begg): a tool for aligning your frame', 'https://www.inlineplanet.com/11/11/tool-for-aligning-frame.html', 'B'),
    S('BEGG-FA', 'Inline Planet (Begg): frame alignment, fore and aft', 'https://www.inlineplanet.com/09/09/begg-frame-alignment.html', 'B'),
    S('BEGG-WEAR', 'Inline Planet (Begg): reading wheel wear', 'https://www.inlineplanet.com/10/12/begg-wheel-wear.html', 'B'),
    S('BEGG-SHIM', 'Inline Planet (Begg): shims', 'https://www.inlineplanet.com/09/06/begg-shims.html', 'B'),
    S('BEGG-ANKLE', 'Inline Planet (Begg): ankle bone pain', 'https://www.inlineplanet.com/2007-07/begg03.html', 'B'),
    S('BEGG-PRON', 'Inline Planet (Begg): pronation', 'https://www.inlineplanet.com/09/06/begg-pronation.html', 'B'),
    S('PLETT-TOE', 'Inline Planet (Plett): toe pushing', 'https://www.inlineplanet.com/2007-11/toe_push.html', 'B'),
    S('PLETT-BL', 'Inline Planet (Plett): preventing blisters', 'https://www.inlineplanet.com/11/05b/preventing-blisters.html', 'B'),
    S('SP-FIT', 'SkatePro: fitting and spot-heating skates', 'https://www.skatepro.com/en-us/a753.htm', 'B'),
    S('INDY', 'IndySpeed: heat-molding instructions', 'http://www.indyspeed.org/equipment/HeatMoldingInstuctions.pdf', 'B'),
    S('RLE', 'Roller en Ligne: stretching a carbon boot', 'https://en.rollerenligne.com/?p=88122', 'B'),
    S('MILLER', 'Get Rolling: skating foot pain', 'https://getrolling.com/orbit/sk8pain.html', 'B'),
    S('EZEE', 'Ezeefit 3 mm ankle booties', 'https://www.inlinewarehouse.com/Ezeefit_3mm_Ankle_Booties/descpage-EZ3MM.html', 'B'),
    S('WILDSNOW', 'WildSnow: DIY boot-fitting tricks', 'https://wildsnow.com/27283/diy-boot-fitting-tricks/', 'B'),
    S('SNOWBRAINS', 'SnowBrains: DIY boot fitting, part 2', 'https://snowbrains.com/d-i-y-boots-fitting-part-2-dialing-in-the-perfect-fit', 'B'),
    S('HEEL-LOCK', 'Road Runner Sports: heel-lock lacing', 'https://www.roadrunnersports.com/blog/heel-lock-lacing-2/', 'B'),
    S('LACE-BITE', 'Lace bite', 'https://en.wikipedia.org/wiki/Lace_bite', 'B'),
    S('SSPEI', 'Speed Skate PEI: advanced equipment notes', 'http://speedskatepei.ca/advanced-equipment-notes/', 'B'),
    S('ISBS', 'ISBS: plantar pressure in inline skating', 'https://ojs.ub.uni-konstanz.de/cpa/article/view/961', 'A'),
    S('DUNNE', 'Dunne et al. 2026, skate setup variability (Sports)', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC13418510/', 'A'),
    S('MERCK', 'Merck Manual: interdigital (Morton) neuroma', 'https://www.merckmanuals.com/professional/musculoskeletal-and-connective-tissue-disorders/foot-and-ankle-disorders/interdigital-neuroma', 'A'),
    S('MET-PAD', 'Podiatry Today: orthotic treatment of metatarsalgia', 'https://hmpgloballearningnetwork.com/site/podiatry/guide-orthotic-treatment-metatarsalgia', 'A'),
    S('DPN', 'Radiopaedia: deep peroneal nerve entrapment', 'https://www.radiopaedia.org/articles/deep-peroneal-nerve-entrapment', 'A'),
    S('MMB', 'Radiopaedia: medial malleolar bursitis', 'https://radiopaedia.org/articles/medial-malleolar-bursitis-1', 'A'),
    S('HAGLUND', 'HealthLink BC: Haglund’s deformity', 'https://www.healthlinkbc.ca/healthwise/haglunds-deformity-pump-bump', 'A'),
    S('SUBUNG', 'Cleveland Clinic: subungual hematoma', 'https://my.clevelandclinic.org/health/diseases/subungual-hematoma', 'A'),
    S('AKH-AN', 'AboutKidsHealth: accessory navicular', 'https://www.aboutkidshealth.ca/accessory-navicular', 'A'),
    S('INLINECZ', 'Inlinecentrum: choosing and placing a frame', 'https://www.inlinecentrum.cz/en/advisory-centre-how-to-choose-skate-frame/', 'C'),
    S('GS-AN', 'Golden Skate forum: accessory navicular and boots', 'https://goldenskate.com/forum/threads/navicular-accessory-syndrome.75967/', 'C'),
    S('BONT-SLIP', 'Bont: Slipstream inline boot', 'https://bont.com/products/slipstream-inline-boot', 'A'),
    S('BONT-VAY7', 'Bont: Vaypor VII forged carbon boot', 'https://bont.com/blogs/new-skate-products/vaypor-vii-inline-speed-skate-boot-forged-carbon', 'A'),
    S('BONT-SIZING-OLD', 'Bont: sizing (older chart)', 'https://korea.bont.com/pages/sizing', 'A'),
    S('IW-SR3', 'Inline Warehouse: Bont Semi Race III boots', 'https://www.inlinewarehouse.com/Bont_Semi_Race_III_Boots/descpage-BSR3B.html', 'B'),
    S('RLE-SR3', 'Roller en Ligne: testing the Bont Semi Race III', 'https://en.rollerenligne.com/materiel/testing-the-bont-semi-race-iii-long-distance-skate/', 'B'),
    S('IW-URBAN', 'Inline Warehouse: anatomy of an urban inline skate', 'https://www.inlinewarehouse.com/Anatomy_of_an_Urban_Inline_Skate/catpage-URBANAT.html', 'B'),
    S('EB-MOUNTS', 'Endless Blading: 165 vs UFS vs Trinity frames', 'https://help.endlessblading.com/article/83-165-ufs-trinity-frame-comparison', 'B'),
    S('EB-NEXT', 'Endless Blading: Powerslide Next fit guide', 'https://help.endlessblading.com/article/101-powerslide-next-fit-guide', 'B'),
    S('IW-MYFIT', 'Inline Warehouse: Powerslide MyFit liner molding', 'https://www.inlinewarehouse.com/Powerslide_MyFit_Liner_Molding_Socks_2/descpage-904380.html', 'B'),
    S('INTUITION', 'Intuition Liners: home fitting', 'https://intuitionliners.com/home-fitting/', 'A'),
    S('IW-STRIDE', 'Inline Warehouse: Powerslide Stride Control wedges', 'https://www.inlinewarehouse.com/Powerslide_Frame_Control_Inserts_-_Wedges/descpage-STRID.html', 'B'),
    S('PS-TRINITYX', 'Powerslide: Trinity X mounting', 'https://powerslide.com/blogs/technologies/trinity-x', 'A'),
    S('MECH', 'Reasoning from skating mechanics (not from a published source)', '', 'C'),
  ].map((s) => [s.key, s]),
)
