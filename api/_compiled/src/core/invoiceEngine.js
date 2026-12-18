// Organization Billing Profile, Client Billing Profile, Deterministic GST/Tax Engine,
// Indian Numbering Amount-in-Words, and Professional Corporate A4 Portrait Invoice PDF Generator.

                                                                                        
                                                                                    
                                                                      

                                             
                    
                    
                   
                  
               
                
                    
                  
                  
                
                
                  
                          
                
              
                
              
                          
                   
                        
                   
                     
                
                              
                        
                        
                       
                          
                              
                            
                        
                               
                     
 

                                  
                      
                   
              
               
                    
                         
                     
 

                                           
                        
                             
                       
                    
                    
                    
                        
                     
                        
                                                                           
 

const orgProfiles = new Map                                    ();

export function getOrganizationBillingProfile(agencyId        , agencyName = 'Opositive')                             {
  const cleanName = agencyName.trim() || 'Opositive';
  return orgProfiles.get(agencyId) || {
    brandName: cleanName,
    legalName: `${cleanName} Digital Solutions Pvt Ltd`,
    orgType: 'Private Limited',
    address: '402, Trade Tower, MG Road',
    city: 'Bengaluru',
    state: 'Karnataka',
    stateCode: '29',
    pinCode: '560001',
    country: 'India',
    email: 'billing@opositive.io',
    phone: '+91 80 4123 9000',
    website: 'https://opositive.io',
    gstStatus: 'Registered',
    gstin: '29AABCO1234F1Z5',
    cin: 'U72900KA2021PTC148902',
    llpin: '',
    pan: 'AABCO1234F',
    beneficiaryName: `${cleanName} Digital Solutions Pvt Ltd`,
    bankName: 'HDFC Bank',
    accountNumber: '123456789101',
    ifscCode: 'HDFC0000123',
    branchName: 'MG Road, Bengaluru',
    upiId: 'billing@opositive.okhdfcbank',
    paymentInstructions: 'Please remit payment to the beneficiary bank account referencing the invoice number.',
    invoicePrefix: 'INV',
    financialYear: '2026-27',
    nextSequence: 105,
    defaultCurrency: 'INR',
    defaultPaymentTerms: 'Net 15 Days',
    defaultTaxRateBps: 1800,
    signatoryName: 'Arjun Malhotra',
    signatoryDesignation: 'Finance & Billing Lead',
    footerNote: 'Powered by Sutram · Agency Operating System',
  };
}

export function setOrganizationBillingProfile(agencyId        , profile                            )       {
  if (profile.gstStatus === 'Registered' && profile.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(profile.gstin.trim())) {
    throw new Error('Enter a valid 15-character GSTIN format (e.g. 27AABCU9603R1ZM).');
  }
  orgProfiles.set(agencyId, profile);
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighties'.replace('ies', 'y'), 'Ninety'];

function twoDigitWords(n        )         {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
}

function threeDigitWords(n        )         {
  const h = Math.floor(n / 100);
  const rem = n % 100;
  return (h ? ONES[h] + ' Hundred' + (rem ? ' ' : '') : '') + (rem ? twoDigitWords(rem) : '');
}

export function amountInWordsInr(minor        )         {
  const totalRupees = Math.round(Math.abs(minor) / 100);
  if (totalRupees === 0) return 'Indian Rupees Zero Only';
  const crore = Math.floor(totalRupees / 10000000);
  const lakh = Math.floor((totalRupees % 10000000) / 100000);
  const thousand = Math.floor((totalRupees % 100000) / 1000);
  const rest = totalRupees % 1000;
  const parts           = [];
  if (crore) parts.push(`${threeDigitWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (rest) parts.push(threeDigitWords(rest));
  return `Indian Rupees ${parts.join(' ')} Only`;
}

export function calculateInvoiceTotals(
  lines                   ,
  opts                                                                                              ,
)                           {
  let subtotalMinor = 0;
  let discountTotalMinor = 0;
  let taxableMinor = 0;
  let taxTotalMinor = 0;
  const applyGst = opts.gstStatus === 'Registered' && opts.supplyType !== 'non_gst';

  for (const ln of lines) {
    const gross = Math.round(ln.qty * ln.rateMinor);
    const disc = Math.round(ln.discountMinor || 0);
    const taxable = Math.max(0, gross - disc);
    const tax = applyGst ? Math.round((taxable * ln.taxRateBps) / 10000) : 0;
    subtotalMinor += gross;
    discountTotalMinor += disc;
    taxableMinor += taxable;
    taxTotalMinor += tax;
  }

  const cgstMinor = applyGst && opts.supplyType === 'intra_state' ? Math.floor(taxTotalMinor / 2) : 0;
  const sgstMinor = applyGst && opts.supplyType === 'intra_state' ? taxTotalMinor - cgstMinor : 0;
  const igstMinor = applyGst && opts.supplyType === 'inter_state' ? taxTotalMinor : 0;
  const totalMinor = taxableMinor + taxTotalMinor;

  const docTitle                                       = opts.isDraft
    ? 'Draft Invoice'
    : applyGst
      ? 'Tax Invoice'
      : opts.gstStatus === 'Exempt'
        ? 'Bill of Supply'
        : 'Invoice';

  return {
    subtotalMinor,
    discountTotalMinor,
    taxableMinor,
    cgstMinor,
    sgstMinor,
    igstMinor,
    taxTotalMinor,
    totalMinor,
    amountInWords: (opts.currency || 'INR') === 'INR' ? amountInWordsInr(totalMinor) : `${opts.currency} ${(totalMinor / 100).toFixed(2)}`,
    docTitle,
  };
}

function escPdf(s        )         {
  return String(s || '')
    .replace(/[^\x20-\x7E]/g, (ch) => (ch === '₹' ? 'INR ' : ch === '—' || ch === '–' ? '-' : ' '))
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

const fmtInr = (minor        , cur = 'INR') => `${cur} ${Math.round(minor / 100).toLocaleString('en-IN')}`;

export function buildProfessionalInvoicePdf(opts   
                                  
                                                                                                                            
            
                   
                      
                    
                   
                     
                      
                       
                      
                              
                      
                       
                           
                        
    
                           
 )             {
  const { org, client, invoice, lines } = opts;
  const calc = calculateInvoiceTotals(lines, { gstStatus: org.gstStatus, supplyType: invoice.supplyType, isDraft: invoice.isDraft, currency: invoice.currency });

  const ops           = [];
  const txt = (x        , y        , str        , size = 9.5, bold = false, rgb                           = [0.09, 0.09, 0.09]) => {
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x} ${y} Tm (${escPdf(str)}) Tj ET`);
  };
  const rect = (x        , y        , w        , h        , rgb                          , fill = true) => {
    ops.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} ${fill ? 'rg' : 'RG'} ${x} ${y} ${w} ${h} re ${fill ? 'f' : 'S'}`);
  };
  const line = (x1        , y1        , x2        , y2        , lw = 0.75) => {
    ops.push(`${lw} w 0.88 0.89 0.91 RG ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  // White A4 Portrait background (595 x 842)
  rect(0, 0, 595, 842, [1, 1, 1], true);
  rect(0, 836, 595, 6, [0.902, 0, 0], true); // Sutram red top accent rule

  // Section A — Organization Header (Top Left) + Section B — Invoice Identification (Top Right)
  txt(36, 804, org.legalName, 16, true, [0.063, 0.063, 0.063]);
  let oy = 789;
  if (org.brandName && org.brandName !== org.legalName) { txt(36, oy, `Brand: ${org.brandName}`, 9, false, [0.4, 0.44, 0.52]); oy -= 13; }
  if (org.address) { txt(36, oy, `${org.address}${org.city ? ', ' + org.city : ''}`, 8.5, false, [0.3, 0.3, 0.3]); oy -= 12; }
  if (org.gstStatus === 'Registered' && org.gstin) { txt(36, oy, `GSTIN: ${org.gstin}`, 8.5, true, [0.1, 0.1, 0.1]); oy -= 12; }
  if (org.orgType === 'Private Limited' && org.cin) { txt(36, oy, `CIN: ${org.cin}`, 8.5, false, [0.3, 0.3, 0.3]); oy -= 12; }
  if (org.orgType === 'LLP' && org.llpin) { txt(36, oy, `LLPIN: ${org.llpin}`, 8.5, false, [0.3, 0.3, 0.3]); oy -= 12; }
  if (org.pan) { txt(36, oy, `PAN: ${org.pan}`, 8.5, false, [0.3, 0.3, 0.3]); oy -= 12; }
  txt(36, oy, `${org.email}${org.phone ? ' · ' + org.phone : ''}`, 8.5, false, [0.4, 0.44, 0.52]);

  // Top Right Title & Metadata
  txt(385, 804, calc.docTitle.toUpperCase(), 18, true, [0.902, 0, 0]);
  txt(385, 787, `Invoice #: ${invoice.number}`, 9.5, true);
  txt(385, 773, `Issue Date: ${invoice.issueDate}`, 8.5, false);
  txt(385, 760, `Due Date: ${invoice.dueDate}`, 8.5, false);
  txt(385, 747, `Period: ${invoice.period}`, 8.5, false);
  if (invoice.isSample) txt(385, 733, 'SAMPLE / NON-STATUTORY RECORD', 8, true, [0.85, 0.46, 0.02]);

  line(36, 718, 559, 718, 1);

  // Section C — Bill To
  rect(36, 636, 523, 72, [0.97, 0.97, 0.98], true);
  txt(46, 692, 'BILL TO', 8, true, [0.4, 0.44, 0.52]);
  txt(46, 676, client.legalName, 11, true);
  if (client.address) txt(46, 662, client.address, 8.5);
  if (client.gstin) txt(46, 648, `Client GSTIN: ${client.gstin}${client.state ? ' · State: ' + client.state : ''}`, 8.5);
  else if (client.contactName) txt(46, 648, `Attn: ${client.contactName}`, 8.5);

  // Section D — Service & Amount Table
  let ty = 602;
  rect(36, ty, 523, 22, [0.063, 0.063, 0.063], true);
  txt(44, ty + 7, '#', 8, true, [1, 1, 1]);
  txt(66, ty + 7, 'Service Description', 8, true, [1, 1, 1]);
  txt(260, ty + 7, 'SAC', 8, true, [1, 1, 1]);
  txt(315, ty + 7, 'Qty', 8, true, [1, 1, 1]);
  txt(365, ty + 7, 'Rate', 8, true, [1, 1, 1]);
  txt(445, ty + 7, 'Tax', 8, true, [1, 1, 1]);
  txt(500, ty + 7, 'Total', 8, true, [1, 1, 1]);

  ty -= 22;
  lines.forEach((ln, idx) => {
    const gross = Math.round(ln.qty * ln.rateMinor) - Math.round(ln.discountMinor || 0);
    const applyGst = org.gstStatus === 'Registered' && invoice.supplyType !== 'non_gst';
    const tax = applyGst ? Math.round((gross * ln.taxRateBps) / 10000) : 0;
    if (idx % 2 === 1) rect(36, ty, 523, 22, [0.97, 0.97, 0.98], true);
    line(36, ty, 559, ty, 0.5);
    txt(44, ty + 7, String(idx + 1), 8.5);
    txt(66, ty + 7, ln.description.slice(0, 34), 8.5, true);
    txt(260, ty + 7, ln.sacCode || '998361', 8.5);
    txt(315, ty + 7, `${ln.qty} ${ln.unit}`, 8.5);
    txt(365, ty + 7, fmtInr(ln.rateMinor, invoice.currency), 8.5);
    txt(445, ty + 7, applyGst ? `${ln.taxRateBps / 100}%` : '0%', 8.5);
    txt(500, ty + 7, fmtInr(gross + tax, invoice.currency), 8.5, true);
    ty -= 22;
  });

  // Section E — Financial Summary
  const tdsMinor = Math.max(0, Math.round(Number(invoice.tdsMinor || 0)));
  const netReceivableMinor = Math.max(0, calc.totalMinor - tdsMinor);
  const statusLabel = String(invoice.paymentStatus || (invoice.isDraft ? 'Draft' : 'Pending')).toUpperCase();
  const statusRgb                           =
    statusLabel === 'PAID' ? [0.08, 0.52, 0.24] : statusLabel === 'OVERDUE' ? [0.902, 0, 0] : [0.15, 0.35, 0.72];

  ty -= 18;
  rect(320, ty - 116, 239, 128, [0.97, 0.97, 0.98], true);
  rect(320, ty - 116, 239, 128, [0.88, 0.89, 0.91], false);
  txt(332, ty - 6, 'Taxable Value:', 9); txt(465, ty - 6, fmtInr(calc.taxableMinor, invoice.currency), 9, true);
  if (calc.cgstMinor > 0) {
    txt(332, ty - 22, 'CGST (9%):', 9); txt(465, ty - 22, fmtInr(calc.cgstMinor, invoice.currency), 9);
    txt(332, ty - 38, 'SGST (9%):', 9); txt(465, ty - 38, fmtInr(calc.sgstMinor, invoice.currency), 9);
  } else if (calc.igstMinor > 0) {
    txt(332, ty - 22, 'IGST (18%):', 9); txt(465, ty - 22, fmtInr(calc.igstMinor, invoice.currency), 9);
  } else {
    txt(332, ty - 22, 'Applicable Tax:', 9); txt(465, ty - 22, 'NIL (Non-GST)', 9);
  }
  txt(332, ty - 54, 'Gross Total:', 9, true); txt(465, ty - 54, fmtInr(calc.totalMinor, invoice.currency), 9, true);
  txt(332, ty - 70, 'Less TDS (194J 10%):', 9); txt(465, ty - 70, tdsMinor > 0 ? `- ${fmtInr(tdsMinor, invoice.currency)}` : 'INR 0', 9);
  line(332, ty - 80, 548, ty - 80, 0.75);
  txt(332, ty - 98, 'Net Payable:', 10.5, true); txt(465, ty - 98, fmtInr(netReceivableMinor, invoice.currency), 10.5, true, [0.902, 0, 0]);

  txt(36, ty - 6, 'Amount in Words:', 8.5, true, [0.4, 0.44, 0.52]);
  txt(36, ty - 22, calc.amountInWords.slice(0, 54), 9, true);
  txt(36, ty - 44, `Payment Status: ${statusLabel}${invoice.paymentRef ? ' (Ref: ' + invoice.paymentRef + ')' : ''}`, 9, true, statusRgb);
  if (typeof invoice.paidMinor === 'number' && invoice.paidMinor > 0) {
    txt(36, ty - 60, `Amount Received: ${fmtInr(invoice.paidMinor, invoice.currency)}`, 8.5, false, [0.08, 0.52, 0.24]);
  }

  // Section F — Bank & Payment Details
  const by = Math.min(ty - 120, 260);
  rect(36, by - 76, 310, 88, [0.98, 0.98, 0.99], true);
  rect(36, by - 76, 310, 88, [0.88, 0.89, 0.91], false);
  txt(46, by - 2, 'BANK & PAYMENT DETAILS', 8, true, [0.4, 0.44, 0.52]);
  txt(46, by - 18, `Beneficiary: ${org.beneficiaryName || org.legalName}`, 8.5, true);
  txt(46, by - 32, `Bank: ${org.bankName || 'Configured in Billing Profile'}${org.branchName ? ' · ' + org.branchName : ''}`, 8.5);
  txt(46, by - 46, `A/C: ${org.accountNumber || '—'}  |  IFSC: ${org.ifscCode || '—'}`, 8.5);
  txt(46, by - 60, `Terms: ${org.defaultPaymentTerms}${org.upiId ? ' · UPI: ' + org.upiId : ''}`, 8.5);

  // Section G — Signatory & Footer
  txt(390, by - 10, `For ${org.legalName}`, 9, true);
  txt(390, by - 52, org.signatoryName, 9, true);
  txt(390, by - 64, org.signatoryDesignation, 8, false, [0.4, 0.44, 0.52]);

  line(36, 44, 559, 44, 0.75);
  txt(36, 26, org.footerNote, 8, false, [0.4, 0.44, 0.52]);
  txt(495, 26, 'Page 1 of 1', 8, true);

  const stream = ops.join('\n');
  const objs = [
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Type /Pages /Kids [5 0 R] /Count 1 >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Page /Parent 3 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 1 0 R /F2 2 0 R >> >> /Contents 4 0 R >>',
    '<< /Type /Catalog /Pages 3 0 R >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objs.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 6 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}


//# sourceURL=src\core\invoiceEngine.ts