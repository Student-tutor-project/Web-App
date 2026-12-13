// Sample chats for messages.html?demo: what a 15-year-old volunteer sees. A chat with a centre's
// staff team, a VIA group chat, and a one-to-one with another under-18 volunteer.
// No database, nothing is saved.
const ago = (mins) => new Date(Date.now() - mins * 60000).toISOString();
const BEDOK = "org-bedok";

export function demoChats() {
  const me = "me", rahman = "rahman", koh = "koh", arjun = "arjun", sofia = "sofia";
  return {
    me,
    contacts: {
      ready: true,
      staff: false,
      centres: [
        { org_id: BEDOK, name: "Bedok Community Club", area: "Bedok" },
        { org_id: "org-tampines", name: "Tampines West CC", area: "Tampines" },
      ],
      people: [
        { user_id: arjun, name: "Arjun", kind: "volunteer", centre: null, can_direct: true },
        { user_id: sofia, name: "Sofia", kind: "volunteer", centre: null, can_direct: true },
        { user_id: "daniel", name: "Daniel", kind: "volunteer", centre: null, can_direct: false },
      ],
      my_volunteers: [],
    },
    chats: [
      { id: "centre-1", track: "centre", title: "Wei Ling and Bedok Community Club", people: "Mr Koh, Ms Rahman", my_role: "volunteer",
        is_open: true, frozen: false, closes_at: null, unread: 1, has_minor: true, unsafe: false, org_id: BEDOK },
      { id: "via-1", track: "via_group", title: "Reading buddies, Bedok CC", people: "Ms Rahman, Mr Koh, Arjun, Sofia", my_role: "volunteer",
        is_open: true, frozen: false, closes_at: null, unread: 0, has_minor: true, unsafe: false, org_id: BEDOK },
      { id: "direct-1", track: "direct", title: "", people: "Sofia", my_role: "volunteer",
        is_open: true, frozen: false, closes_at: null, unread: 0, has_minor: true, unsafe: false, org_id: null },
    ],
    members: {
      "centre-1": [
        { user_id: rahman, role: "staff", display_name: "Ms Rahman", is_minor: false },
        { user_id: koh, role: "staff", display_name: "Mr Koh", is_minor: false },
        { user_id: me, role: "volunteer", display_name: "Wei Ling", is_minor: true },
      ],
      "via-1": [
        { user_id: rahman, role: "staff", display_name: "Ms Rahman", is_minor: false },
        { user_id: koh, role: "staff", display_name: "Mr Koh", is_minor: false },
        { user_id: me, role: "volunteer", display_name: "Wei Ling", is_minor: true },
        { user_id: arjun, role: "volunteer", display_name: "Arjun", is_minor: true },
        { user_id: sofia, role: "volunteer", display_name: "Sofia", is_minor: true },
      ],
      "direct-1": [
        { user_id: me, role: "volunteer", display_name: "Wei Ling", is_minor: true },
        { user_id: sofia, role: "volunteer", display_name: "Sofia", is_minor: true },
      ],
    },
    messages: {
      "centre-1": [
        { id: 1, sender_id: me, body: "Hi, is the Saturday Maths slot for P5 still open? I can come from January.", created_at: ago(60 * 26) },
        { id: 2, sender_id: rahman, body: "Hi Wei Ling, yes it is. Apply on the volunteer page and we'll look at it this week.", created_at: ago(60 * 25) },
        { id: 3, sender_id: koh, body: "Bring your school PE shirt on the first day so the families know you.", created_at: ago(14) },
      ],
      "via-1": [
        { id: 11, sender_id: rahman, body: "Welcome, everyone. Reading buddies starts this Saturday, 2 to 4pm, in the Bedok CC library room (level 2). Please come by 1.45pm.", created_at: ago(60 * 50) },
        { id: 12, sender_id: arjun, body: "Thanks Ms Rahman. Should we bring our own books?", created_at: ago(60 * 49) },
        { id: 13, sender_id: koh, body: "No need, we have a box of picture books for P1 to P3.", created_at: ago(60 * 48) },
        { id: 14, sender_id: sofia, body: "Got it, see you Saturday!", created_at: ago(60 * 47) },
      ],
      "direct-1": [
        { id: 21, sender_id: sofia, body: "Want to plan the phonics games together before Saturday?", created_at: ago(60 * 5) },
        { id: 22, sender_id: me, body: "Yes! I'll write a list of words for the P1 kids.", created_at: ago(60 * 4) },
      ],
    },
  };
}
