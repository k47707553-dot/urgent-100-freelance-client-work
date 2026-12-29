from openpyxl import Workbook,load_workbook
from openpyxl.styles import Font,PatternFill,Alignment,Border,Side,Protection
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
import datetime as dt,sys
wb=Workbook();w=wb.active;w.title="Date Entry"
A=lambda **k:Font(name="Arial",**k);fill=lambda c:PatternFill("solid",fgColor=c)
thin=Border(*[Side(style="thin",color="BFBFBF")]*4);un=Protection(locked=False);INP=fill("FFF2CC")
w.sheet_view.showGridLines=False
for c,n in zip("ABCDEF",(3,24,20,16,34,3)):w.column_dimensions[c].width=n
w["B2"]="Date entry";w["B2"].font=A(size=16,bold=True)
w["B3"]="Fill in the yellow cells. Set the rule once, then enter dates below.";w["B3"].font=A(size=10,color="595959")
w["B5"]="Dates must be";w["C5"]="On or after"
w["B6"]="Cutoff date";w["C6"]=dt.date(2027,1,1)
w["B7"]="Current rule";w["C7"]='=IF(ISNUMBER($C$6),"Only dates "&LOWER($C$5)&" "&TEXT($C$6,"dd mmm yyyy")&" are accepted","Enter a cutoff date first")'
w["B8"]="Dates to fix";w["C8"]='=COUNTIF($D$12:$D$511,"Fix date")'
for r in range(5,9):w[f"B{r}"].font=A(size=11,bold=True);w[f"C{r}"].font=A(size=11);w[f"C{r}"].alignment=Alignment(horizontal="left")
for c in("C5","C6"):w[c].fill=INP;w[c].border=thin;w[c].protection=un;w[c].font=A(size=11,color="0000FF")
w["C6"].number_format="dd mmm yyyy";w["C8"].number_format="0"
for c,t in zip("BCDE",("Item","Date","Check","Notes")):
    x=w[f"{c}11"];x.value=t;x.font=A(size=11,bold=True,color="FFFFFF");x.fill=fill("1F4E3D");x.border=thin;x.alignment=Alignment(horizontal="left",vertical="center")
OK='AND(ISNUMBER({c}),ISNUMBER($C$6),OR(AND($C$5="Before",{c}<$C$6),AND($C$5="On or before",{c}<$C$6+1),AND($C$5="After",{c}>=$C$6+1),AND($C$5="On or after",{c}>=$C$6)))'
for r in range(12,512):
    w[f"D{r}"]=f'=IF(C{r}="","",IF({OK.format(c=f"C{r}")},"OK","Fix date"))'
    for c in "BCDE":
        x=w[f"{c}{r}"];x.border=thin;x.font=A(size=11);x.alignment=Alignment(horizontal="left")
        if c!="D":x.protection=un
        if c=="C":x.fill=INP;x.number_format="dd mmm yyyy"
w["B12"]="Example row (delete me)";w["C12"]=dt.date(2027,1,15)
v=DataValidation(type="list",formula1='"Before,On or before,After,On or after"',allow_blank=False,showErrorMessage=True,errorStyle="stop",errorTitle="Choose from the list",error="Pick Before, On or before, After, or On or after.");w.add_data_validation(v);v.add("C5")
v=DataValidation(type="date",operator="between",formula1="36526",formula2="73050",allow_blank=False,showErrorMessage=True,errorStyle="stop",errorTitle="Not a valid date",error="Enter a real date, for example 01/01/2027.");w.add_data_validation(v);v.add("C6")
f="="+OK.format(c="C12");f=f[1:];assert len(f)<=255,len(f)
v=DataValidation(type="custom",formula1=f,allow_blank=False,showErrorMessage=True,errorStyle="stop",errorTitle="Date not allowed",error="This date is outside the allowed range. See 'Current rule' in cell C7 at the top of the sheet, then try again.",showInputMessage=True,promptTitle="Enter a date",prompt="Must match the current rule in C7.");w.add_data_validation(v);v.add("C12:C511")
w.conditional_formatting.add("C12:D511",FormulaRule(formula=['$D12="Fix date"'],fill=fill("F8CBAD"),font=Font(color="9C0006",bold=True)))
w.freeze_panes="A12";w.protection.sheet=True;w.protection.formatColumns=False;w.protection.sort=False
w.page_setup.fitToWidth=1;w.page_setup.fitToHeight=0;w.sheet_properties.pageSetUpPr.fitToPage=True;w.print_title_rows="11:11"
h=wb.create_sheet("How it works");h.sheet_view.showGridLines=False;h.column_dimensions["A"].width=3;h.column_dimensions["B"].width=30;h.column_dimensions["C"].width=84
R=[("How it works",None),("Set the rule","On 'Date Entry', choose Before, On or before, After, or On or after in C5. Type the cutoff date in C6."),("Typing a date","A date that breaks the rule brings up an error and is not accepted. Text and impossible dates are refused too."),("Pasting a date","Excel skips validation when someone pastes. The Check column catches those: the row turns red and says 'Fix date'."),("Changing the cutoff later","Dates already entered are checked again straight away. 'Dates to fix' in C8 shows how many no longer fit."),("Rows covered","Rows 12 to 511 (500 dates)."),("Protection","Formulas are locked with no password, so nobody overwrites them by accident. Review > Unprotect Sheet turns it off.")]
for i,(a,b) in enumerate(R):
    r=2+i;h[f"B{r}"]=a;h[f"B{r}"].font=A(size=16 if i==0 else 11,bold=True);h[f"B{r}"].alignment=Alignment(vertical="top")
    if b:h[f"C{r}"]=b;h[f"C{r}"].font=A(size=11);h[f"C{r}"].alignment=Alignment(wrap_text=True,vertical="top");h.row_dimensions[r].height=33
wb.save(sys.argv[1])
# logic test: same formula, every rule x boundary values
from openpyxl import Workbook as WB
t=WB();s=t.active;exp=[];r=1;cut=dt.datetime(2027,1,1)
for rule,fn in(("Before",lambda d:d<cut),("On or before",lambda d:d<cut+dt.timedelta(1)),("After",lambda d:d>=cut+dt.timedelta(1)),("On or after",lambda d:d>=cut)):
    for d in(dt.datetime(2026,12,31),cut,dt.datetime(2027,1,1,15,30),dt.datetime(2027,1,2),dt.datetime(2030,2,28),"31/31/2027","soon"):
        for c,val in zip("ABC",(rule,cut,d)):s[f"{c}{r}"]=val
        s[f"D{r}"]="="+OK.replace("$C$6",f"$B${r}").replace("$C$5",f"$A${r}").format(c=f"C{r}");exp.append(fn(d) if not isinstance(d,str) else False);r+=1
s[f"A{r}"]="After";s[f"C{r}"]=cut;s[f"D{r}"]="="+OK.replace("$C$6",f"$B${r}").replace("$C$5",f"$A${r}").format(c=f"C{r}");exp.append(False)
t.save(sys.argv[2]);import json;json.dump(exp,open(sys.argv[3],"w"))
