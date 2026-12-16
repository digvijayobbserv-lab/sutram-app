export class WebsiteError extends Error {}
export const domainKey=(host       )=>host.toLowerCase().replace(/^www\./,'');
export function businessWebsite(input        ){
  const value=typeof input==='string'?input.trim():'';
  if(!value)throw new WebsiteError('Enter your agency website.');
  if(value.includes('@'))throw new WebsiteError('Enter the official website domain, not an email address.');
  if(value.length>500||/[\s\\?#%]/.test(value)||!/^(?:https?:\/\/)?[^/:]+\/?$/i.test(value))
    throw new WebsiteError('Use a homepage address such as https://agency.com without a page path, port or query.');
  let site    ;
  try{site=new URL('https://'+value.replace(/^https?:\/\//i,''));}
  catch{throw new WebsiteError('Check the spelling of the website domain.');}
  const host=site.hostname;
  if(host.length>253||!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)||
    /(^|\.)(localhost|local|localdomain|internal|test|example|invalid|lan|home|arpa|onion|corp|intranet|supabase\.co|supabase\.com|googleapis\.com)$/.test(host))
      throw new WebsiteError('Enter a public business domain. Private addresses and IP literals are blocked.');
  if(/(^|\.)(facebook\.com|fb\.com|instagram\.com|linkedin\.com|youtube\.com|youtu\.be|t\.co|x\.com|twitter\.com|threads\.net|tiktok\.com|reddit\.com|pinterest\.com|linktr\.ee|bit\.ly|tinyurl\.com|wa\.me|t\.me)$/.test(host))
    throw new WebsiteError('Use the official company domain instead of a social profile or short link.');
  return site;
}
export const stages=['Validating website','Discovering relevant pages','Extracting company information','Analyzing services and industry','Checking source evidence','Preparing business profile'];
export const factLabels                      ={
 brandName:'Brand name',legalName:'Legal company name',description:'Business overview',industry:'Primary industry',businessModel:'Business model',
 founded:'Founded',headquarters:'Headquarters',offices:'Office locations',country:'Country',officialEmail:'Business email',phone:'Business phone',
 size:'Reported team size',services:'Primary services',specialties:'Specialized services',targets:'Industries served',customers:'Customers',
 markets:'Markets',credentials:'Credentials',social:'Social profiles'
};
                                                                                           
                                                                                                                                                                           
                                                                                                                                


//# sourceURL=src\core\businessWebsite.ts