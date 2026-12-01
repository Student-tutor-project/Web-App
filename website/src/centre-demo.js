// Sample data for the centre dashboard's demo (centre.html?demo). Nothing here is saved:
// it lives in memory for this tab, so a centre can try every button safely.
// The centre, the students and the groups are made up.

const day = (offset, h = 0) => { const d = new Date(); d.setHours(h, 0, 0, 0); d.setDate(d.getDate() + offset); return d.toISOString(); };

export function demoData() {
  return {
    centre: {
      kind: "community_club",
      name: "Seri Taman Community Club",
      type: "Community club",
      area: "Taman Jurong",
      serves: "Primary 3 to 6 children from families nearby", description: "A neighbourhood club in Taman Jurong running homework support for Primary 3 to 6 children whose families cannot afford tuition. Our staff stay in the room for every session, and the children come from families we already work with.",
      address: "10 Taman Road, Singapore 000000",
      registration: "Sample UEN T00CC0000A",
      contact: "Nurul Hassan, Programme executive",
      phone: "+65 0000 0000",
      status: "verified",
      verifiedAt: day(-21),
      conductAt: day(-21),
    },
    roles: [
      { id: "r1", title: "Primary 5 Maths homework club", what: "Help small groups of P5 children with their school Maths homework. Our staff stay in the room.",
        subjects: ["Maths"], levels: ["Primary 5", "Primary 6"], day: "Tuesdays", start: "16:00", end: "18:00", startsOn: day(-14).slice(0, 10),
        where: "centre", room: "Activity Room 2", places: 4, minAge: 15, status: "open" },
      { id: "r2", title: "Saturday English reading corner", what: "Read with P3 and P4 children and help them with comprehension practice.",
        subjects: ["English"], levels: ["Primary 3", "Primary 4"], day: "Saturdays", start: "10:00", end: "12:00", startsOn: day(-7).slice(0, 10),
        where: "centre", room: "Library corner, Level 1", places: 6, minAge: 13, status: "open" },
      { id: "r3", title: "PSLE Science revision", what: "Go through past-year PSLE Science questions with P6 children before the exam.",
        subjects: ["Science"], levels: ["Primary 6"], day: "Thursdays", start: "19:00", end: "21:00", startsOn: day(-70).slice(0, 10),
        where: "centre", room: "Seminar Room", places: 3, minAge: 16, status: "closed" },
    ],
    applications: [
      { id: "a1", roleId: "r2", kind: "group", name: "Wei Jie", members: ["Wei Jie", "Hui Min", "Arjun", "Nur Aisyah"], level: "Secondary 3",
        subjects: ["English", "Maths"], under18: true, note: "We're a class doing our VIA project together and can come every Saturday this term.", appliedAt: day(-2, 20), status: "waiting" },
      { id: "a2", roleId: "r2", kind: "one", name: "Priya", level: "JC 1", subjects: ["English", "General Paper"], under18: true,
        note: "I help my younger cousins with reading and enjoy it.", appliedAt: day(-1, 18), status: "waiting" },
      { id: "a3", roleId: "r1", kind: "one", name: "Marcus", level: "Polytechnic, Year 1", subjects: ["Maths", "Physics"], under18: false,
        note: "", appliedAt: day(0, 9), status: "waiting" },
      { id: "a4", roleId: "r1", kind: "one", name: "Shi Ting", level: "Secondary 4", subjects: ["Maths"], under18: true, note: "", appliedAt: day(-12, 15), status: "accepted" },
      { id: "a5", roleId: "r1", kind: "one", name: "Daniel", level: "JC 2", subjects: ["Maths", "Chemistry"], under18: false, note: "", appliedAt: day(-12, 16), status: "accepted" },
      { id: "a6", roleId: "r1", kind: "one", name: "Kavya", level: "Secondary 4", subjects: ["Maths", "Science"], under18: true, note: "", appliedAt: day(-11, 10), status: "accepted" },
    ],
    sessions: [
      { id: "s1", roleId: "r1", date: day(-4, 16), children: 9, entries: [
        { id: "h1", name: "Shi Ting", hours: 2, status: "logged" },
        { id: "h2", name: "Daniel", hours: 2, status: "logged" },
        { id: "h3", name: "Kavya", hours: 2, status: "logged" },
      ] },
      { id: "s2", roleId: "r1", date: day(-11, 16), children: 11, entries: [
        { id: "h4", name: "Shi Ting", hours: 2, status: "confirmed" },
        { id: "h5", name: "Daniel", hours: 2, status: "confirmed" },
        { id: "h6", name: "Kavya", hours: 1.5, status: "logged" },
      ] },
      { id: "s3", roleId: "r3", date: day(-63, 19), children: 7, entries: [
        { id: "h7", name: "Daniel", hours: 2, status: "confirmed" },
        { id: "h8", name: "Ethan", hours: 2, status: "confirmed" },
      ] },
      { id: "s4", roleId: "r3", date: day(-56, 19), children: 8, entries: [
        { id: "h9", name: "Daniel", hours: 2, status: "confirmed" },
        { id: "h10", name: "Ethan", hours: 2, status: "confirmed" },
      ] },
      { id: "s5", roleId: "r3", date: day(-49, 19), children: 6, entries: [
        { id: "h11", name: "Ethan", hours: 2, status: "confirmed" },
      ] },
    ],
  };
}
