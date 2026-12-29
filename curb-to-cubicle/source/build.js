const { applyTheme } = require("/root/.claude/skills/synced/bac82814-a7cf-4d07-84ca-39c0a3da0d0f_7a43d381-a943-4358-a193-47065867eb02/pptx/scripts/apply_theme.js");
const P = require('pptxgenjs');
const THEME = { name: "Curb to Cubicle", headFontFace: "Arial", bodyFontFace: "Arial", colors: { dk1: "22262E", lt1: "FFFFFF", dk2: "3C4149", lt2: "ECEEF0", accent1: "FFC629", accent2: "C4573F", accent3: "6FA9BF", accent4: "56863F", accent5: "B9BEC5", accent6: "5B6B84", hlink: "A34430", folHlink: "5B6B84" } };
const IMG = __dirname + "/";

function deck(title) {
  const p = new P(); p.layout = "LAYOUT_WIDE"; p.title = title; p.theme = { headFontFace: "Arial", bodyFontFace: "Arial" };
  const C = p.SchemeColor;
  const ttl = (w = 12.1) => ({ placeholder: { options: { name: "title", type: "title", x: .6, y: .5, w, h: .8, fontSize: 36, bold: true, color: C.text1, align: "left", valign: "top", margin: 0 }, text: "" } });
  const num = c => ({ x: 12.2, y: 6.91, w: .5, h: .34, fontSize: 12, color: c, align: "right", valign: "middle", margin: 0 });
  p.defineSlideMaster({ title: "COVER", background: { color: C.background1 }, objects: [
    { placeholder: { options: { name: "title", type: "title", x: .6, y: .55, w: 11.5, h: 1.0, fontSize: 48, bold: true, color: C.text1, align: "left", valign: "top", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "sub", type: "body", x: .6, y: 1.55, w: 8.2, h: .8, fontSize: 20, color: C.text1, align: "left", valign: "top", margin: 0 }, text: "" } }] });
  p.defineSlideMaster({ title: "SCENE_LIGHT", background: { color: C.background1 }, objects: [ttl()], slideNumber: num(C.text1) });
  p.defineSlideMaster({ title: "SCENE_DARK", background: { color: C.background1 }, objects: [ttl()], slideNumber: num(C.background1) });
  p.defineSlideMaster({ title: "SCENE_HALF", background: { color: C.background1 }, objects: [ttl(6)], slideNumber: num(C.text1) });
  p.defineSlideMaster({ title: "PLAIN", background: { color: C.background1 }, objects: [ttl()], slideNumber: num(C.text1) });
  return { p, C };
}
const T = (s, t, o) => s.addText(t, { isTextBox: true, margin: 0, align: "left", valign: "top", ...o });
function cols(s, C, items, { x = .6, y = 1.5, w = 12.1, gap = .45, h = 1.55, fs = 16 } = {}) {
  const cw = (w - gap * (items.length - 1)) / items.length;
  items.forEach(([a, b], i) => T(s, [{ text: a, options: { bold: true, fontSize: 18, breakLine: true, paraSpaceAfter: 4 } }, { text: b, options: { fontSize: fs } }],
    { x: x + i * (cw + gap), y, w: cw, h, color: C.text1, objectName: "Point " + (i + 1) }));
}
const STOPS = ["Curb", "Dock", "Glass", "Lobby", "Restrooms", "Floors", "Cubicle"];
function route(s, p, C, k, dark) {
  STOPS.forEach((n, i) => {
    const box = { x: .6 + i * 1.5, y: 6.91, w: 1.3, h: .34, fontSize: 13, align: "center", valign: "middle", margin: 0, objectName: "Stop: " + n };
    if (i === k) s.addText(n, { ...box, shape: p.shapes.ROUNDED_RECTANGLE, rectRadius: .17, fill: { color: C.accent1 }, color: C.text1, bold: true });
    else s.addText(n, { ...box, isTextBox: true, color: dark ? C.background1 : C.text1 });
  });
}
const scene = (s, f, alt) => s.addImage({ path: IMG + f, x: 0, y: 0, w: 13.333, h: 7.5, altText: alt, objectName: "Scene" });

async function client() {
  const { p, C } = deck("Clean from the curb to the cubicle"); let s;
  p.addSection({ title: "The walk" }); const W = { sectionTitle: "The walk" };

  s = p.addSlide({ masterName: "COVER", ...W }); scene(s, "scene-1.png", "Street outside an office building with a cleaning van and a team member sweeping by a yellow curb");
  s.addText("Clean from the curb to the cubicle", { placeholder: "title" });
  s.addText("One in-house team for everything people see between your parking lot and their desk", { placeholder: "sub" });
  T(s, "[Company name]   |   Prepared for [client, building]", { x: .6, y: 7.02, w: 9, h: .3, fontSize: 14, color: C.background1, objectName: "Company and client" });
  s.addNotes(`OPEN
"Before I talk about us, I'd like to walk your building the way a visitor does. Seven stops, starting where they park."

Then click. The picture moves with you, so keep walking and keep talking. Spend about 30 to 40 seconds a stop.

BEFORE THE MEETING
Replace the company name, client and building on this slide. Drive the lot first and note one thing you saw, good or bad.`);

  s = p.addSlide({ masterName: "SCENE_LIGHT", ...W }); scene(s, "scene-2.png", "One team member picks litter from the lawn while another pressure washes the sidewalk");
  s.addText("The first impression is the parking lot", { placeholder: "title" });
  cols(s, C, [["Lots and lawns", "Kept free of trash, so the property looks cared for before anyone parks."], ["Sidewalks", "Pressure washed bright white. Stains and gum come off."], ["Entryways", "Freshly washed, so the dirt stops outside the door."]]);
  route(s, p, C, 0, false);
  s.addNotes(`SAY
"Your tenants have an opinion of this building before they touch the door. A lot of janitorial contracts start at the lobby. Ours starts here."

ASK
"Who looks after the lot and the sidewalks for you today?"

LISTEN FOR
A second or third vendor, or "nobody, really". Write the name down. You will need it on the "One provider" slide.`);

  s = p.addSlide({ masterName: "SCENE_LIGHT", ...W }); scene(s, "scene-3.png", "Loading dock with a truck, and a team member pressure washing beside a dumpster");
  s.addText("We clean where the trucks and dumpsters are", { placeholder: "title" });
  cols(s, C, [["Loading docks", "Pressure washed, not just swept."], ["Dumpster areas", "Washed down, so spills and smells don't travel to the entrance."], ["One crew", "The company that cleans the lobby also cleans the dock."]]);
  route(s, p, C, 1, false);
  s.addNotes(`SAY
"This is the part of the building nobody shows you on a tour. We start work on it before we go inside."

ASK
"When was the dock last pressure washed?"

TIP
Building engineers tend to care about this stop most. Look at them when you say it.`);

  s = p.addSlide({ masterName: "SCENE_HALF", ...W }); scene(s, "scene-4.png", "Two window cleaners on a swing stage; the glass above them is clean and the glass below is still streaked");
  s.addText("Glass so clean nobody notices it", { placeholder: "title" });
  T(s, [{ text: "Ground floor to top floor", options: { bold: true, fontSize: 18, breakLine: true, paraSpaceAfter: 4 } }, { text: "No water stains and no lawn debris on the glass.", options: { fontSize: 16, breakLine: true, paraSpaceAfter: 14 } }, { text: "Any building", options: { bold: true, fontSize: 18, breakLine: true, paraSpaceAfter: 4 } }, { text: "We clean high-rise windows however complex the building is, with our own people.", options: { fontSize: 16 } }],
    { x: .6, y: 2.05, w: 5.6, h: 2.1, color: C.text1, objectName: "Points" });
  route(s, p, C, 2, false);
  s.addNotes(`SAY
"Look at the windows they've done and the ones they haven't. That's the whole pitch for window cleaning."
"High-rise work often means a specialist subcontractor. We do it ourselves."

ASK
"How often are the windows done, and is that on the same contract?"`);

  s = p.addSlide({ masterName: "SCENE_DARK", ...W }); scene(s, "scene-5.png", "Building lobby with a receptionist and a uniformed porter cleaning the floor");
  s.addText("Fresh air as soon as the doors open", { placeholder: "title" });
  cols(s, C, [["Hospital-grade products", "They leave the lobby smelling fresh, clean and pleasant."], ["Porters you can recognize", "Always in our branded uniform with a name tag."], ["Porters you can talk to", "English-speaking or bilingual, so a tenant can ask for help."]]);
  route(s, p, C, 3, true);
  s.addNotes(`SAY
"Now we're inside. The first thing a visitor notices here is the air."
"The second is whether the person cleaning looks like they belong. Ours wear a uniform and a name tag every day."

ASK
"Do your tenants know who your cleaners are?"`);

  s = p.addSlide({ masterName: "SCENE_DARK", ...W }); scene(s, "scene-6.png", "Restroom with sinks, mirrors and stalls, and a team member mopping the floor");
  s.addText("Restrooms cleaned to a medical standard", { placeholder: "title" });
  cols(s, C, [["Trained for healthcare", "All of our cleaning staff are trained to medical cleaning standards."], ["Used in your building", "Your restrooms get people with the same training as our hospital crews."], ["Common areas too", "Break rooms, corridors and shared spaces are part of the same job."]]);
  route(s, p, C, 4, true);
  s.addNotes(`SAY
"If a tenant is going to complain about one room, it's this one."
"We clean hospitals and surgical centers. We don't keep a lower standard for offices."

ASK
"What's the most common cleaning complaint you get?"

TIP
Let them finish. If the answer is restrooms, stay on this slide.`);

  s = p.addSlide({ masterName: "SCENE_DARK", ...W }); scene(s, "scene-7.png", "One team member dusts overhead pipes, one polishes a stone floor, one steam cleans carpet");
  s.addText("Every floor, and everything overhead", { placeholder: "title" });
  cols(s, C, [["Stone, tile and vinyl", "Stone honed and polished. Waxed and poly-coated tile, stone and vinyl stripped and sealed."], ["Carpet", "True steam and hot water. Cleaning chemicals are fully removed, so nothing stays behind to attract dirt."], ["High dusting", "Pipes, beams and ledges, with no height limit."]]);
  route(s, p, C, 5, true);
  s.addNotes(`SAY
"When chemicals are left in a carpet, they attract more dirt. We use steam, hot water and encapsulation chemicals only, and we take all of it back out."

ASK
"What flooring do you have, and who maintains it now?"

GOOD TO KNOW
Honing and polishing: natural stone.
Stripping and sealing: waxed and poly-coated tile, stone and vinyl.
Carpet: true steam and hot water; encapsulation chemicals only, always removed completely.`);

  s = p.addSlide({ masterName: "SCENE_DARK", ...W }); scene(s, "scene-8.png", "Office at night with cubicles; team members wipe a workstation and empty a bin");
  s.addText("And it finishes at the desk", { placeholder: "title" });
  cols(s, C, [["Offices and cubicles", "The part your tenants see all day gets the same care as the lobby."], ["Full-time people", "Mostly full-time associates, usually working more than 30 hours a week."], ["One company throughout", "Seven stops, and you never had to call anyone else."]]);
  route(s, p, C, 6, true);
  s.addNotes(`SAY
"That's the walk. Seven stops, from the curb to the cubicle, and one company did all of it."

ASK
"How many different companies would it take to do that walk in your building today?"

Pause here. Let them count. Their number is your next slide.`);

  p.addSection({ title: "The offer" }); const O = { sectionTitle: "The offer" };

  s = p.addSlide({ masterName: "PLAIN", ...O }); s.addText("One provider instead of six", { placeholder: "title" });
  T(s, "What it can take today", { x: .6, y: 1.5, w: 5.6, h: .35, fontSize: 18, bold: true, color: C.text1, objectName: "Label today" });
  ["Janitorial", "Window cleaning", "Pressure washing", "Floor care", "Carpet cleaning", "Emergency response"].forEach((v, i) => {
    s.addText([{ text: v, options: { bold: true, fontSize: 16, breakLine: true } }, { text: "Its own contract, invoice and contact", options: { fontSize: 13 } }],
      { shape: p.shapes.RECTANGLE, x: .6 + (i % 2) * 2.95, y: 2.05 + Math.floor(i / 2) * 1.5, w: 2.75, h: 1.3, fill: { color: C.background2 }, color: C.text1, align: "left", valign: "middle", margin: 12, objectName: "Vendor: " + v });
  });
  s.addShape(p.shapes.RIGHT_ARROW, { x: 6.52, y: 3.85, w: .75, h: .7, fill: { color: C.text1 }, objectName: "Arrow" });
  T(s, "What it takes with us", { x: 7.6, y: 1.5, w: 5.1, h: .35, fontSize: 18, bold: true, color: C.text1, objectName: "Label with us" });
  s.addText([{ text: "One company", options: { bold: true, fontSize: 36, breakLine: true, paraSpaceAfter: 12 } }, { text: "One contract and one fixed cost", options: { fontSize: 20, breakLine: true, paraSpaceAfter: 6 } }, { text: "One person to call about any of it", options: { fontSize: 20, breakLine: true, paraSpaceAfter: 6 } }, { text: "Our own employees, never subcontractors", options: { fontSize: 20 } }],
    { shape: p.shapes.RECTANGLE, x: 7.6, y: 2.05, w: 5.1, h: 4.3, fill: { color: C.accent1 }, color: C.text1, align: "left", valign: "middle", margin: 20, objectName: "One provider" });
  s.addNotes(`SAY
"You said it takes [their number]. Each one has a contract, an invoice and somebody to chase."
"When the lobby floor is wet because the window crew came through, whose problem is it? With us it's always ours."

TIP
Talk about the vendors they actually have. If they have three, say three. Don't argue for six.`);

  s = p.addSlide({ masterName: "SCENE_LIGHT", ...O }); scene(s, "scene-medical.png", "Two uniformed team members walk from a hospital to an office building");
  s.addText("We bring hospital training to your office", { placeholder: "title" });
  cols(s, C, [["Where we specialize", "Hospital systems, surgical centers and medical office buildings."], ["Who gets trained", "All of our cleaning staff, to medical cleaning standards."], ["What you get", "Medical-grade cleaning in an ordinary commercial building."]]);
  s.addNotes(`SAY
"We specialize in medical buildings, so everyone on our team is trained to that standard. The person who cleans your office has had the same training."

IF THEY ASK FOR PROOF
Offer a reference from a medical client. Bring the contact details; don't promise to send them later.

[Add: names of medical clients who have agreed to be mentioned.]`);

  s = p.addSlide({ masterName: "SCENE_DARK", ...O }); scene(s, "scene-response.png", "A leaking pipe floods a corridor; an occupant phones while a team member extracts the water");
  s.addText("Call us, and we respond the same hour", { placeholder: "title" });
  cols(s, C, [["Something isn't right", "A missed bin or a streaked door gets a same-day, same-hour response."], ["Something went wrong", "Floods, spills and bloodborne pathogens. The same number handles all of it."], ["Save this number", "[Response line]\n[Account manager, name and mobile]"]]);
  s.addNotes(`SAY
"Every cleaning company misses something sooner or later. What matters is how long it stays missed."
"Same day, same hour. That covers a complaint, and it covers a flood."

ASK
"Last time you had a leak or a spill, how long did it take for someone to arrive?"

BEFORE THE MEETING
Put the real response number and account manager on this slide.`);

  s = p.addSlide({ masterName: "SCENE_DARK", ...O }); scene(s, "scene-team.png", "Five uniformed team members with name tags, each carrying the tools for a different job");
  s.addText("The people who'll be in your building", { placeholder: "title" });
  cols(s, C, [["Full-time", "Mostly full-time staff, usually over 30 hours a week."], ["Easy to identify", "Branded uniform and name tag, every shift."], ["Easy to talk to", "English-speaking or bilingual porters."], ["Ours", "On our payroll. We never subcontract."]], { gap: .35 });
  s.addNotes(`SAY
"We don't treat this as part-time work. Most of our people are full-time, and all of them are ours."

ASK
"How often does the cleaning crew change on you now?"

TIP
Property owners worry about who has keys. Facility managers worry about retraining a new crew. In-house, mostly full-time staff speaks to both.`);

  s = p.addSlide({ masterName: "PLAIN", ...O }); s.addText("One fixed cost per square foot", { placeholder: "title" });
  T(s, "It's usually at, or slightly above, what you now pay for janitorial alone. We can do that because all of the work stays in-house.", { x: .6, y: 1.38, w: 12.1, h: .62, fontSize: 18, color: C.text1, objectName: "Lead" });
  const b = (t, o = {}) => ({ text: t, options: { color: C.text1, ...o } }), hd = (t, al) => b(t, { bold: true, fill: { color: C.accent1 }, align: al || "left" });
  const rows = [[hd("Service"), hd("What you pay today, per year", "right"), hd("With us", "right")]];
  ["Janitorial", "Windows", "Pressure washing", "Hard floors", "Carpet", "High dusting", "Emergency response"].forEach(r => rows.push([b(r), b("$ ________", { align: "right" }), b("Included", { align: "right" })]));
  rows.push([b("Total per year", { bold: true }), b("$ ________", { bold: true, align: "right" }), b("$ ________", { bold: true, align: "right" })], [b("Per square foot", { bold: true }), b("$ ________", { bold: true, align: "right" }), b("$ ________", { bold: true, align: "right" })]);
  s.addTable(rows, { x: .6, y: 2.2, w: 12.1, colW: [4.5, 4.3, 3.3], rowH: .43, fontSize: 16, valign: "middle", border: { type: "none" }, margin: [3, 10, 3, 10], fill: { color: C.background2 }, objectName: "Cost comparison" });
  s.addNotes(`HOW TO USE THIS SLIDE
Fill it in with them, live. Leave presentation mode, or use a printed copy, and write their numbers in the middle column.

SAY
"Let's not compare our price to your janitorial line. Let's compare it to everything on this list."

DO THE MATH TOGETHER
Total per year divided by the building's square feet gives the cost per square foot. Do it for their column first, then for ours.

IF THEY DON'T KNOW A NUMBER
Leave it blank and say so. A blank they have to look up gives you a reason to call back.

NEVER
Never promise "cheaper". The honest claim is: usually at, or slightly above, what they pay for janitorial alone, with everything included.`);

  s = p.addSlide({ masterName: "PLAIN", ...O }); s.addText("Let's walk your building", { placeholder: "title" });
  cols(s, C, [["1.  We walk it together", "Curb to cubicle, the same seven stops, with whoever knows the building best."], ["2.  You get one number", "A fixed cost per square foot with every service included."], ["3.  We start", "On a date that suits your current contract."]], { y: 1.6 });
  T(s, [{ text: "[Your name]", options: { bold: true, breakLine: true } }, { text: "[Phone]   |   [Email]   |   [Website]" }], { x: .6, y: 3.55, w: 12.1, h: .8, fontSize: 20, color: C.text1, objectName: "Contact" });
  s.addImage({ path: IMG + "panorama-strip.png", x: 0, y: 5.35, w: 13.333, h: .9375, altText: "The whole route in one picture, from the street to the cubicles", objectName: "Whole route" });
  s.addNotes(`SAY
"The next step is simple. We walk your building the way we just walked this one, and you'll get one number for all of it."

CLOSE
Offer two specific times. "Tuesday at 9 or Thursday at 2?" gets a date. "Whenever suits you" doesn't.

ASK
"When does your current contract come up for renewal?"`);

  const f = __dirname + "/../Curb-to-Cubicle_Client-Presentation.pptx";
  await p.writeFile({ fileName: f }); await applyTheme(f, THEME);
}

async function rep() {
  const { p, C } = deck("Sales rep playbook"); let s;
  p.addSection({ title: "Playbook" }); const W = { sectionTitle: "Playbook" };
  const b = (t, o = {}) => ({ text: t, options: { color: C.text1, ...o } }), hd = t => b(t, { bold: true, fill: { color: C.accent1 } }), B = t => b(t, { bold: true });
  const tbl = (s, rows, colW, o = {}) => s.addTable(rows, { x: .6, y: 1.5, w: 12.1, colW, fontSize: 14, valign: "middle", border: { type: "none" }, margin: [3, 10, 3, 10], fill: { color: C.background2 }, ...o });

  s = p.addSlide({ masterName: "COVER", ...W }); scene(s, "scene-1.png", "Street outside an office building with a cleaning van");
  s.addText("Sales rep playbook", { placeholder: "title" }); s.addText("How to present Curb to Cubicle, what to ask, and what to say when they push back", { placeholder: "sub" });
  T(s, "Internal. Not for clients.", { x: .6, y: 7.02, w: 9, h: .3, fontSize: 14, color: C.background1, objectName: "Internal label" });

  s = p.addSlide({ masterName: "PLAIN", ...W }); s.addText("The meeting in 20 minutes", { placeholder: "title" });
  tbl(s, [[hd("Minutes"), hd("What you do"), hd("What you should leave with")],
  [B("0 to 2"), b("Open on the street picture. Mention one thing you saw in their lot."), b("They know you've already looked at the building")],
  [B("2 to 7"), b("Walk the seven stops. Ask one question at every stop."), b("A list of every vendor they use")],
  [B("7 to 12"), b("One provider, hospital training, same-hour response, the people."), b("The one problem they care about most")],
  [B("12 to 17"), b("Fill in the cost table together."), b("Their numbers, or the name of who has them")],
  [B("17 to 20"), b("Ask for the walk. Offer two times."), b("A date in the calendar")]], [1.7, 6.1, 4.3], { rowH: [.5, .84, .84, .84, .84, .84], fontSize: 16 });

  s = p.addSlide({ masterName: "PLAIN", ...W }); s.addText("Who you're talking to", { placeholder: "title" });
  tbl(s, [[hd("Role"), hd("Likely worries"), hd("Lead with"), hd("Ask")],
  [B("Property owner"), b("Tenants leaving, total cost, the look of the property"), b("Parking lot, cost per square foot"), b("\"What do tenants mention when they renew, or don't?\"")],
  [B("Project manager"), b("Dates, handovers, too many contractors on site"), b("One provider, never subcontracted"), b("\"Who coordinates the cleaning trades now?\"")],
  [B("Facility manager"), b("Complaints, crews that keep changing, chasing invoices"), b("Same-hour response, full-time staff"), b("\"What's the last complaint you had to deal with?\"")],
  [B("Building engineer"), b("Docks, drains, floors, damage to finishes"), b("Dock, floors, high dusting"), b("\"Which surface gives you the most trouble?\"")]], [2.3, 3.6, 2.9, 3.3], { rowH: [.5, 1.05, 1.05, 1.05, 1.05], fontSize: 15 });

  s = p.addSlide({ masterName: "PLAIN", ...W }); s.addText("When they push back", { placeholder: "title" });
  tbl(s, [[hd("They say"), hd("You say")],
  [B("\"You're more than we pay now.\""), b("\"More than janitorial, maybe slightly. Does that figure include windows, floors, carpet and pressure washing? Let's add those in and compare.\"")],
  [B("\"We're happy with our cleaners.\""), b("\"Good. Who does your windows and your dock? Could we walk those two with you?\"")],
  [B("\"One company can't be good at everything.\""), b("\"Fair question. Pick the job you think we'd be worst at, and I'll put you in touch with a client we do it for.\"")],
  [B("\"We're locked into a contract.\""), b("\"When does it end? Let's walk the building now, so you have a number ready when it does.\"")],
  [B("\"Everyone says they respond fast.\""), b("\"Here's the number. Our commitment is same day, same hour. How long did your last callout take?\"")]], [4.2, 7.9], { rowH: [.5, .9, .9, .9, .9, .9], fontSize: 15 });

  s = p.addSlide({ masterName: "PLAIN", ...W }); s.addText("What to look for on the walk", { placeholder: "title" });
  tbl(s, [[hd("Stop"), hd("Look at"), hd("Write down")],
  [B("Curb"), b("Trash, gum, stains, planting beds"), b("Sidewalk area, current vendor")],
  [B("Dock"), b("Dumpster pad, drains, smells"), b("Water supply point, access hours")],
  [B("Glass"), b("Water stains, hard-to-reach panes"), b("Floors, roof access, last cleaned")],
  [B("Lobby"), b("Entry mats, fingerprints, air"), b("Floor type, busy hours")],
  [B("Restrooms"), b("Corners, grout, supplies"), b("Number of rooms and fixtures")],
  [B("Floors"), b("Dull traffic lanes, carpet spots, ledges and pipes"), b("Square feet of each surface, ceiling height")],
  [B("Cubicle"), b("Bins, desks, under furniture"), b("Occupants, alarm and key arrangements")]], [1.9, 5.4, 4.8], { rowH: [.5, .64, .64, .64, .64, .64, .64, .64], fontSize: 16 });

  s = p.addSlide({ masterName: "PLAIN", ...W }); s.addText("Ready to present? Check yourself", { placeholder: "title" });
  const list = (t, x, items, box) => {
    T(s, t, { x, y: 1.5, w: 5.7, h: .4, fontSize: 20, bold: true, color: C.text1, objectName: t });
    items.forEach((it, i) => {
      s.addShape(box ? p.shapes.RECTANGLE : p.shapes.MATH_MULTIPLY, { x, y: 2.12 + i * .86, w: .3, h: .3, fill: { color: box ? C.background1 : C.accent2 }, line: box ? { color: C.text1, width: 1.75 } : undefined, objectName: box ? "Checkbox" : "Cross" });
      T(s, it, { x: x + .5, y: 2.13 + i * .86, w: 5.1, h: .7, fontSize: 16, color: C.text1, objectName: t + " " + (i + 1) });
    });
  };
  list("I can", .6, ["Name the seven stops in order, without the slides", "Explain how we clean carpet in one sentence", "Say why one fixed cost covers everything", "List what our emergency response covers", "Answer all five objections out loud"], true);
  list("I never say", 7, ["\"We're the cheapest.\" We don't promise that.", "\"Guaranteed\", unless it's in the contract", "A client's name without their permission", "Anything bad about their current cleaners", "A start date operations hasn't agreed to"], false);

  const f = __dirname + "/../Curb-to-Cubicle_Sales-Rep-Playbook.pptx";
  await p.writeFile({ fileName: f }); await applyTheme(f, THEME);
}
Promise.all([client(), rep()]).then(() => console.log("built"));
