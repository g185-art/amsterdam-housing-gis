export const PROFILE_KEY = "housingTenantProfileV1";
export const FIELDS = [
  {id:"firstName",label:"名 / First name",type:"text",required:true,domain:"注册必填；与证件完全一致",campus:"注册必填；与证件完全一致",max:80},
  {id:"lastName",label:"姓 / Last name",type:"text",required:true,domain:"注册必填",campus:"注册必填",max:80},
  {id:"email",label:"联系邮箱 / Email",type:"email",required:true,domain:"注册与账户登录",campus:"注册与账户登录",max:254},
  {id:"phone",label:"手机号 / Phone",type:"tel",required:true,placeholder:"例如 +31 …",domain:"注册必填",campus:"注册必填",max:30},
  {id:"birthDate",label:"出生日期 / Birth date",type:"date",required:true,domain:"注册必填；Standard 入住时须 18–22 岁",campus:"注册必填",max:10},
  {id:"status",label:"当前身份",type:"select",options:[["","请选择"],["student","学生"],["professional","在职 / Young professional"],["self-employed","自雇 / ZZP"],["phd","博士 / 博士后"],["other","其他，需向公寓核实"]],domain:"学生或符合要求的 Young professional",campus:"在荷兰有效在读；博士/博士后不符合现行条件",max:30},
  {id:"school",label:"学校 / 教育机构",type:"text",domain:"学生需在读证明",campus:"荷兰 MBO / HBO / WO 在读证明",max:160},
  {id:"academicYear",label:"在读证明对应学年",type:"text",placeholder:"例如 2026–2027",domain:"以当前在读证明为准",campus:"当前学年有效在读证明",max:40},
  {id:"employer",label:"雇主 / 自雇机构（如适用）",type:"text",domain:"职业申请人材料按身份核对",campus:"不能替代学生在读资格",max:160},
  {id:"monthlyIncome",label:"税前月收入 EUR（如适用）",type:"number",domain:"职业申请人至少 2 × 基础租金；学生不适用最低收入",campus:"官网目前以学生在读为核心要求",max:15},
  {id:"annualIncome",label:"税前年收入 EUR（如适用）",type:"number",domain:"Standard 官网 2026 年上限 €60,105；住房许可需核对",campus:"此处不作为自动资格判断",max:15},
  {id:"moveInDate",label:"希望入住日期",type:"date",domain:"选定房号后核对可选日期",campus:"选定房号后核对可选日期",max:10},
  {id:"monthlyBudget",label:"每月总预算 EUR",type:"number",domain:"你的偏好，需包含服务费；不是注册字段",campus:"你的偏好，需包含服务费；不是注册字段",max:15},
  {id:"domainEmail",label:"OurDomain 登录邮箱",type:"email",domain:"不填时使用上面的联系邮箱",campus:"不适用",max:254},
  {id:"campusEmail",label:"OurCampus 登录邮箱",type:"email",domain:"不适用",campus:"不填时使用上面的联系邮箱",max:254}
];
export const DOCUMENTS = [
  {id:"identity",label:"有效护照 / ID / 居留证件",domain:"所需身份证明",campus:"所需身份证明；按官网要求遮盖 BSN 和证件底部号码行"},
  {id:"residence",label:"居留许可（国际学生按要求）",domain:"按个人身份及官网要求",campus:"FAQ 对国际学生列出居留许可"},
  {id:"enrollment",label:"当前学年的有效在读证明",domain:"学生申请人",campus:"学生申请人必备"},
  {id:"portrait",label:"个人证件照 / Portrait photo",domain:"用于住户 ID；FAQ 列出",campus:"FAQ 列出 Profile photo"},
  {id:"employment",label:"劳动合同 / Employment contract",domain:"职业申请人按要求",campus:"不能代替在读证明"},
  {id:"payslips",label:"最近 3 份工资单",domain:"职业申请人按要求",campus:"当前通用学生清单未列出"},
  {id:"employerStatement",label:"雇主声明（如适用）",domain:"官网注明无固定期限劳动合同有例外",campus:"当前通用学生清单未列出"},
  {id:"selfEmployment",label:"KvK 注册及最近年度报表（自雇）",domain:"自雇申请人按要求",campus:"不能代替在读证明"},
  {id:"housingPermit",label:"住房许可要求已核对",domain:"Standard 官方列为需要",campus:"官方列为不需要"},
  {id:"paymentReady",label:"申请费及押金的支付准备",domain:"申请费 €100；付款后才占住房源",campus:"申请费 €100；官网建议桌面电脑付款"}
];
export function emptyProfile(){return {version:1,values:{},documents:{},automation:{openOnVacancy:false,loginEmailOnVacancy:false},savedAt:0};}
export function validateProfile(input){
  const out=emptyProfile();
  for(const f of FIELDS){
    const value=String(input?.values?.[f.id] || '').trim();
    if(value.length>f.max)throw new Error(f.label+'内容过长');
    if(value && f.type==='email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw new Error(f.label+'格式不正确');
    if(value && f.type==='number' && (!/^\d+(?:\.\d{1,2})?$/.test(value) || Number(value)>100000000))throw new Error(f.label+'须为有效非负金额');
    if(value && f.type==='date'){
      const date=new Date(value+'T12:00:00Z');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==value)throw new Error(f.label+'不是有效日期');
      if(f.id==='birthDate' && date>Date.now())throw new Error('出生日期不能在未来');
    }
    if(value && f.options && !f.options.some(([v])=>v===value))throw new Error(f.label+'选项无效');
    out.values[f.id]=value;
  }
  for(const d of DOCUMENTS)out.documents[d.id]=input?.documents?.[d.id]===true;
  out.automation.openOnVacancy=input?.automation?.openOnVacancy===true;
  out.automation.loginEmailOnVacancy=input?.automation?.loginEmailOnVacancy===true;
  if(out.automation.loginEmailOnVacancy){
    for(const site of ['domain','campus'])if(!loginEmail(out,site))throw new Error('自动登录第一步需要两家各自的登录邮箱，或共用的联系邮箱');
    out.automation.openOnVacancy=true;
  }
  out.savedAt=Date.now();return out;
}
export function loginEmail(profile,site){return profile.values?.[site+'Email'] || profile.values?.email || '';}
export function readiness(profile){const list=FIELDS.filter(f=>f.required);return {done:list.filter(f=>!!profile.values?.[f.id]).length,total:list.length};}
export function profileHints(profile){
  const hints=[],v=profile.values || {};
  if(v.birthDate && v.moveInDate){
    const [by,bm,bd]=v.birthDate.split('-').map(Number),[y,m,d]=v.moveInDate.split('-').map(Number);
    const age=y-by-((m<bm || (m===bm&&d<bd))?1:0);
    if(age<18 || age>22)hints.push('按你填写的日期，入住时年龄为 '+age+' 岁，不在 OurDomain Standard 官网列出的 18–22 岁范围内，请先核实房型。');
  }
  if(v.status && v.status!=='student')hints.push('OurCampus 现行条件要求有效学生在读，工作或博士身份本身不能代替该要求。');
  if(v.annualIncome && Number(v.annualIncome)>60105)hints.push('填写的年收入超过 OurDomain Standard 官网 2026 年列出的 €60,105，上线申请前应核实资格。');
  return hints;
}
