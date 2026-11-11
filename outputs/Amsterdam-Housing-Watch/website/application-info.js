// Public, manually reviewed guidance. No listing availability or applicant records.
const checked='2026-11-11';
const evidence=(source,...more)=>({status:'verified',sources:[source,...more],checked});
const fact=(source,en,zh,nl)=>({...evidence(source),text:{en,'zh-CN':zh,nl}});
const review=(entry,...sources)=>({...entry,status:'review',sources:[...entry.sources,...sources]});
const unknown=()=>({status:'unknown',sources:[],checked:null});
const od='https://www.thisisourdomain.nl';
const se='https://studentexperience.com';
const xior='https://www.xiorstudenthousing.eu/netherlands/amsterdam';
const odBook=od+'/book-now';
const odSouth=od+'/amsterdam-south-east';
const odDiemen=od+'/amsterdam-diemen';
const southFaq=odSouth+'/faq';
const southCriteria=od+'/nl/amsterdam-south-east-zuidoost/criteria';
const diemenCriteria=odDiemen+'/criteria';
const minFaq=se+'/faq/amsterdam-minervahaven';
const minPrices=se+'/studios-minervahaven';
const minBook=se+'/studios?locationId=2&los=shortstay';
const url=(value,source=value)=>({...evidence(source),url:value});
const odDeposit=(source)=>fact(source,'Two months of base rent. Confirm the amount in the lease.','押金为两个月的基础租金，具体金额以合同为准。','Tweemaal de kale maandhuur. Controleer het bedrag in het huurcontract.');
const xiorInfo=(property)=>({
 website:url(property),application:url(property),
 process:fact(property,'Open the residence page, choose Start your reservation and select a room if offered. Follow Xior’s booking and signing instructions.','在项目官网点击开始预订，有房型可选时选择房间，再按 Xior 的指引完成预订和签约。','Open de locatiepagina, kies Start your reservation en selecteer een kamer indien aangeboden. Volg de boekings- en ondertekeninstructies van Xior.'),
 fee:review(fact(property,'Xior lists a €75 booking fee. Confirm refund terms before paying.','Xior 公布的预订费为 €75。付款前请确认退款条款。','Xior vermeldt €75 boekingskosten. Controleer de terugbetalingsvoorwaarden vóór betaling.')),
 deposit:fact(property,'Two months’ rent under Xior’s Netherlands policy; the first month’s rent is also payable upfront. Confirm the exact calculation with Xior.','按 Xior 荷兰规则，押金相当于两个月租金，首月租金也需预付。具体计算请向 Xior 确认。','Volgens de Nederlandse voorwaarden van Xior bedraagt de borg twee maanden huur; de eerste maand betaal je ook vooraf. Vraag Xior naar de precieze berekening.'),
 charges:unknown(),
 rent:fact(property,'The residence page lists advertised base rents and separate monthly advances. Check the selected room’s total before booking.','项目官网分别列出参考基础租金和每月预付款。预订前请核对所选房间的总价。','De locatiepagina toont de geadverteerde kale huur en aparte maandelijkse voorschotten. Controleer het totaal voor de gekozen kamer.'),
 documents:fact(property,'Prepare a passport (or national ID for EU citizens) and a university admission letter or student card.','准备护照（欧盟公民也可使用本国身份证）和大学录取通知或学生证。','Houd een paspoort (of nationale identiteitskaart voor EU-burgers) en een toelatingsbrief of studentenkaart bij de hand.'),
 eligibility:fact(property,'Xior states that applicants must be at least 18 and enrolled in full-time or part-time study.','Xior 要求申请人年满 18 岁，并在读全日制或非全日制课程。','Xior vereist dat aanvragers minimaal 18 jaar zijn en voltijds of deeltijds studeren.'),
 allocation:unknown()
});
export const applicationFields=Object.freeze(['website','application','process','fee','deposit','charges','rent','documents','eligibility','allocation']);
export const applicationInformation=Object.freeze({
 'domain-south-east':{
  website:url(odSouth+'/home'),application:url(odBook),
  process:fact(southFaq,'Select a unit in the official booking flow, submit the requested documents within 72 hours, and wait for review. If approved, sign and pay the deposit by the stated deadline. The lease is final after countersignature.','在官网选房，并在 72 小时内提交所需文件，等待审核。通过后按期限签约并支付押金；房东会签后合同才生效。','Kies een woning via de officiële boekingsroute en lever binnen 72 uur de documenten aan. Wacht op beoordeling. Teken bij goedkeuring en betaal de borg op tijd. De huur is definitief na medeondertekening.'),
  fee:review(fact(southFaq,'The €100 fee is credited against the first month’s rent if the lease is signed. The FAQ gives differing descriptions of refund exceptions; confirm your case before paying.','申请费为 €100，签约后抵扣首月租金。官网 FAQ 对退款例外的描述不一致，付款前请确认。','De €100 wordt bij ondertekening verrekend met de eerste maand huur. De FAQ beschrijft uitzonderingen op terugbetaling verschillend; vraag dit na vóór betaling.')),
  deposit:odDeposit(southFaq),charges:unknown(),
  rent:fact(od+'/amsterdam-south-east-apartments/standard-studio','The official property page advertises the East House Standard Studio from €498.20 base rent, excluding service costs. This is an advertised rate, not a live offer.','官网目录的 East House Standard Studio 基础租金 €498.20 起，不含服务费。这是目录价，不代表当前有房。','De officiële catalogus vermeldt de East House Standard Studio vanaf €498,20 kale huur, exclusief servicekosten. Dit is een catalogusprijs, geen live aanbod.'),
  documents:fact(southCriteria,'For Standard Studio students, prepare identification and proof of current enrolment. Other units and applicant categories can require additional documents.','申请 Standard Studio 的学生应准备身份证明和在读证明。其他房型或申请类别可能要求补充文件。','Studenten die een Standard Studio aanvragen, bereiden een identiteitsbewijs en bewijs van inschrijving voor. Voor andere woningen of aanvragers kunnen aanvullende stukken gelden.'),
  eligibility:fact(southCriteria,'East House Standard Studio criteria include age 18–22 at move-in and qualifying study for students. Other units have different age, income or permit rules.','East House Standard Studio 要求入住时 18–22 岁；学生需符合在读条件。其他房型的年龄、收入或住房许可要求可能不同。','Voor een East House Standard Studio geldt onder meer een leeftijd van 18–22 bij verhuizing en een passende opleiding voor studenten. Andere woningen hebben andere leeftijds-, inkomens- of vergunningscriteria.'),
  allocation:fact(southFaq,'First come, first served, subject to eligibility review. A paid reservation is not an approved application.','先到先得，但仍需资格审核；支付预订费不代表申请获批。','Op volgorde van binnenkomst, onder voorbehoud van toetsing. Een betaalde reservering is geen goedgekeurde aanvraag.')
 },
 'domain-diemen':{
  website:url(odDiemen+'/faq'),application:url(odBook),
  process:fact(diemenCriteria,'Reserve through OurDomain, then complete the form and upload documents within 72 hours. If approved, sign and pay the deposit within the stated deadline.','通过 OurDomain 预订，在 72 小时内填表上传文件。审核通过后按期限签约并支付押金。','Reserveer via OurDomain, vul het formulier in en upload de documenten binnen 72 uur. Teken bij goedkeuring en betaal de borg binnen de aangegeven termijn.'),
  fee:fact(diemenCriteria,'The criteria page states that the €100 fee is non-refundable and is credited against the first month’s rent if a lease is signed.','资格页注明 €100 申请费不退；签约后抵扣首月租金。','Volgens de criteria zijn de aanvraagkosten van €100 niet terugbetaalbaar; bij een getekende huurovereenkomst worden ze met de eerste huur verrekend.'),
  deposit:odDeposit(diemenCriteria),charges:unknown(),
  rent:fact(odBook,'The official catalogue lists base rent and service costs by room type. Confirm the amount and applicant category in the exact offer.','官网目录按房型列出基础租金和服务费，具体金额及申请类别以对应房源为准。','De officiële catalogus toont kale huur en servicekosten per woningtype. Controleer het bedrag en de doelgroep in het specifieke aanbod.'),
  documents:fact(diemenCriteria,'For the student Superior Studio route, the provider asks for the guarantor’s valid passport and contact and address details. Check the full checklist for your route.','学生申请 Superior Studio 时，官网要求提供担保人的有效护照、联系方式和住址。请核对对应申请类别的完整清单。','Voor de Superior Studio voor studenten vraagt de aanbieder een geldig paspoort en contact- en adresgegevens van de garantsteller. Controleer de volledige lijst voor jouw route.'),
  eligibility:review(fact(diemenCriteria,'The criteria page describes a Superior Studio route for students aged 18–27 with a qualifying guarantor. Confirm the exact advert: the booking catalogue labels Superior Studio for young professionals.','资格页称 18–27 岁、有合格担保人的学生可申请 Superior Studio，但预订目录将该房型标为青年专业人士；请核对具体房源。','De criteria noemen een Superior Studio voor studenten van 18–27 met een geschikte garantsteller. De boekingscatalogus noemt young professionals; controleer de specifieke advertentie.'),odBook),
  allocation:review(fact(diemenCriteria,'The criteria page describes first come, first served; the FAQ also describes a legacy waiting-list exception in Diemen. The current scope of that exception is unconfirmed.','资格页称先到先得，但 FAQ 也提到 Diemen 的旧候补名单例外。目前尚未确认例外适用范围。','De criteria noemen volgorde van binnenkomst, maar de FAQ beschrijft ook een oude wachtlijstuitzondering in Diemen. De huidige reikwijdte daarvan is niet bevestigd.'),odDiemen+'/faq')
 },
 'se-minervahaven':{
  website:url(se+'/student-housing/amsterdam/minervahaven'),application:url(minBook),
  process:fact(minFaq,'Choose a stay and studio type, register in the booking system, select an offered studio, make the down payment and sign digitally. The provider reviews and countersigns eligible bookings.','选择租期和房型，在预订系统注册，选择可选房间，支付预付款并电子签约；通过审核后由运营方会签。','Kies een verblijf en studiotype, registreer je, selecteer een aangeboden studio, betaal de aanbetaling en teken digitaal. De aanbieder beoordeelt en ondertekent goedgekeurde boekingen.'),
  fee:fact(minPrices,'€99.99 down payment is non-refundable and deducted from the first invoice. This is separate from the reservation fee.','€99.99 预付款不退，抵扣首期账单；与预订手续费分开。','De aanbetaling van €99,99 is niet terugbetaalbaar en wordt verrekend met de eerste factuur. Dit staat los van de reserveringskosten.'),
  deposit:fact(minPrices,'The price page lists a €1,750 security deposit. See the FAQ and contract for return conditions.','价格页列出 €1,750 押金；退还条件请查 FAQ 和合同。','Het prijsoverzicht vermeldt €1.750 borg. Zie de FAQ en het contract voor de terugbetalingsvoorwaarden.'),
  charges:fact(minPrices,'A separate €50 reservation fee is due with the first payment. Check cancellation terms in the FAQ.','首期付款另含 €50 预订手续费。取消条款请查 FAQ。','Bij de eerste betaling zijn ook €50 reserveringskosten verschuldigd. Controleer de annuleringsvoorwaarden in de FAQ.'),
  rent:fact(minPrices,'The price schedule lists a 12-month Core studio at €1,550 per month from 7 July 2026. Check the rate for your stay and studio type.','价格表列出自 2026 年 7 月 7 日起，12 个月 Core Studio 月租为 €1,550。请核对对应租期及房型价格。','Volgens het prijsoverzicht kost een Core Studio voor 12 maanden vanaf 7 juli 2026 €1.550 per maand. Controleer het tarief voor jouw verblijf en studiotype.'),
  documents:fact(minFaq,'Upload proof of enrolment through the provider’s portal. Bring valid identification to check-in.','通过官网门户上传在读证明；入住时携带有效身份证明。','Upload een inschrijfbewijs in het portaal van de aanbieder en neem een geldig identiteitsbewijs mee bij het inchecken.'),
  eligibility:fact(minFaq,'The FAQ requires age 16+, enrolment and a temporary stay of up to one year, with foreign nationality and a permanent address outside the Netherlands.','FAQ 要求年满 16 岁、在读、临时居荷不超过一年，并持非荷兰国籍、在荷兰境外有永久住址。','De FAQ vereist een leeftijd van minimaal 16 jaar, inschrijving en tijdelijk verblijf van maximaal één jaar, plus een buitenlandse nationaliteit en een vast adres buiten Nederland.'),
  allocation:fact(minFaq,'The provider states first come, first served for eligible short-stay applicants.','官网说明符合条件的短租申请人按先到先得分配。','De aanbieder vermeldt volgorde van binnenkomst voor shortstay-aanvragers die aan de voorwaarden voldoen.')
 },
 'xior-karspeldreef':xiorInfo(xior+'/karspeldreef-student-accommodation/'),
 'xior-naritaweg':xiorInfo(xior+'/naritaweg-student-accommodation/')
});

export function applicationStatus(entry,now=Date.now()){
 return entry.status==='verified'&&now-Date.parse(entry.checked)>90*86400000?'stale':entry.status;
}
