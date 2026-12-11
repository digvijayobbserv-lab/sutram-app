# Builds the fictional sample contract (DOCX + PDF) used for the AI onboarding demo and tests.
# Requires Microsoft Word on Windows. All names, amounts and domains are fictional.
param([string]$OutDir = (Join-Path $PSScriptRoot '..\samples\contracts'))
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $OutDir | Out-Null
$OutDir = (Resolve-Path $OutDir).Path
$docx = Join-Path $OutDir 'brightpaw-signed-seo-agreement.docx'
$pdf = Join-Path $OutDir 'brightpaw-signed-seo-agreement.pdf'

$word = New-Object -ComObject Word.Application
$word.Visible = $false
# Keep the local Windows/Office user name out of the sample files' metadata.
$savedUserName = $word.UserName
$word.UserName = 'Sutram sample'
try {
  $doc = $word.Documents.Add()
  $sel = $word.Selection
  function Para([string]$text, [int]$bold = 0, [int]$size = 11) {
    $sel.Font.Bold = $bold; $sel.Font.Size = $size; $sel.TypeText($text); $sel.TypeParagraph()
  }
  Para 'DIGITAL MARKETING SERVICES AGREEMENT' 1 16
  Para 'SAMPLE DOCUMENT - FICTIONAL PARTIES FOR SOFTWARE DEMONSTRATION ONLY' 1 9
  Para 'This Agreement is made on 15 December 2026 between Brightpaw Pet Care Private Limited, having its office at 12 Lake View Road, Pune, Maharashtra, India ("Client"), and Opositive Digital LLP ("Agency").'
  Para '1. Term' 1 12
  Para 'This Agreement shall commence on 1 January 2027 and shall remain in force for a period of twelve (12) months, ending on 31 December 2027, unless terminated earlier in accordance with Clause 9.'
  Para '2. Services' 1 12
  Para 'The Agency shall provide Traditional SEO, Content Marketing, Technical SEO, Link Building and Local SEO services for the website https://brightpaw.example.'
  Para '3. Deliverables' 1 12
  Para 'The Agency shall deliver the following each month during the Term:'
  $table = $doc.Tables.Add($sel.Range, 7, 3)
  $table.Borders.Enable = 1
  $rows = @(
    @('Deliverable', 'Quantity', 'Frequency'),
    @('SEO blog articles (1,200+ words)', '8', 'per month'),
    @('Backlinks from DA 40+ websites', '20', 'per month'),
    @('On-page optimisation of priority pages', '10', 'per month'),
    @('Google Business Profile posts', '2', 'per week'),
    @('Technical SEO audit', '1', 'per quarter'),
    @('Monthly performance report and review call', '1', 'per month')
  )
  for ($r = 0; $r -lt $rows.Count; $r++) { for ($c = 0; $c -lt 3; $c++) { $table.Cell($r + 1, $c + 1).Range.Text = $rows[$r][$c] } }
  $sel.EndKey(6) | Out-Null
  $sel.TypeParagraph()
  Para 'In addition, the Agency shall complete a one-time website migration SEO checklist in the first month.'
  Para '4. Responsibilities' 1 12
  Para 'The Client shall provide access to Google Search Console, Google Analytics and the website CMS within 7 days of the start date.'
  Para 'The Client shall be responsible for publishing approved content within 5 business days of approval.'
  Para 'The Agency shall be responsible for keyword research, content creation, outreach and reporting.'
  Para '5. Approvals' 1 12
  Para 'All blog articles require written approval from the Client marketing manager before publication.'
  Para 'The Client shall approve or request changes to submitted content within 3 business days; content not reviewed within this period shall be deemed approved.'
  Para '6. Key Performance Indicators' 1 12
  Para 'KPI: Increase organic traffic by 30% within 6 months of the start date.'
  Para 'KPI: Rank at least 15 priority keywords on the first page of Google by the end of the Term.'
  Para 'KPI: Generate 50 organic leads per month by month 9.'
  Para '7. Fees and Billing' 1 12
  Para 'The Client shall pay a monthly retainer of INR 1,50,000 (Indian Rupees One Lakh Fifty Thousand only) plus GST at 18%.'
  Para 'Invoices shall be raised monthly in advance on the 1st of each month and are payable within 15 days of the invoice date.'
  Para 'The total contract value is INR 18,00,000 excluding taxes.'
  Para '8. Confidentiality' 1 12
  Para 'Each party shall keep the other party''s confidential information secret.'
  Para '9. Termination' 1 12
  Para 'Either party may terminate this Agreement with 30 days written notice.'
  Para 'Signed for Brightpaw Pet Care Private Limited: A. Sample, Director        Signed for Opositive Digital LLP: B. Sample, Partner'
  $props = $doc.BuiltInDocumentProperties
  $author = [System.__ComObject].InvokeMember('Item', 'GetProperty', $null, $props, @('Author'))
  [System.__ComObject].InvokeMember('Value', 'SetProperty', $null, $author, @('Sutram sample')) | Out-Null
  $doc.SaveAs2([string]$docx, 16)
  $doc.SaveAs2([string]$pdf, 17)
  $doc.Close(0)
} finally {
  $word.UserName = $savedUserName
  $word.Quit()
}
Write-Output "Wrote $docx"
Write-Output "Wrote $pdf"
