// Sample chats for messages.html?demo: what a 15-year-old student tutor sees, with one paid lesson
// chat and one VIA group chat run by a community centre. No database, nothing is saved.
const ago = (mins) => new Date(Date.now() - mins * 60000).toISOString();

export function demoChats() {
  const me = "me", lim = "lim", rahman = "rahman", koh = "koh", arjun = "arjun", sofia = "sofia";
  return {
    me,
    chats: [
      { id: "lesson-1", track: "lesson", title: "Lessons with Mrs Lim", people: "Mrs Lim", my_role: "tutor", is_open: true, frozen: false,
        closes_at: ago(-60 * 24 * 20), unread: 1, has_minor: true },
      { id: "via-1", track: "via_group", title: "Reading buddies, Bedok CC", people: "Ms Rahman, Mr Koh, Arjun, Sofia", my_role: "volunteer",
        is_open: true, frozen: false, closes_at: null, unread: 0, has_minor: true },
    ],
    members: {
      "lesson-1": [
        { user_id: me, role: "tutor", display_name: "Wei Ling", is_minor: true },
        { user_id: lim, role: "parent", display_name: "Mrs Lim", is_minor: false },
      ],
      "via-1": [
        { user_id: rahman, role: "staff", display_name: "Ms Rahman", is_minor: false },
        { user_id: koh, role: "staff", display_name: "Mr Koh", is_minor: false },
        { user_id: me, role: "volunteer", display_name: "Wei Ling", is_minor: true },
        { user_id: arjun, role: "volunteer", display_name: "Arjun", is_minor: true },
        { user_id: sofia, role: "volunteer", display_name: "Sofia", is_minor: true },
      ],
    },
    messages: {
      "lesson-1": [
        { id: 1, sender_id: lim, body: "Hi Wei Ling, Jayden has a Maths test on Friday. Could Saturday's lesson focus on algebra?", created_at: ago(60 * 26) },
        { id: 2, sender_id: me, body: "Hi Mrs Lim, yes. Could he bring the questions he got wrong in his last worksheet?", created_at: ago(60 * 25) },
        { id: 3, sender_id: lim, body: "Will do, thank you! He'll join the video call from the lesson card at 10am.", created_at: ago(14) },
      ],
      "via-1": [
        { id: 11, sender_id: rahman, body: "Welcome, everyone. Reading buddies starts this Saturday, 2 to 4pm, in the Bedok CC library room (level 2). Please come by 1.45pm.", created_at: ago(60 * 50) },
        { id: 12, sender_id: arjun, body: "Thanks Ms Rahman. Should we bring our own books?", created_at: ago(60 * 49) },
        { id: 13, sender_id: koh, body: "No need, we have a box of picture books for P1 to P3. Wear your school PE shirt so the families know you.", created_at: ago(60 * 48) },
        { id: 14, sender_id: sofia, body: "Got it, see you Saturday!", created_at: ago(60 * 47) },
      ],
    },
  };
}
