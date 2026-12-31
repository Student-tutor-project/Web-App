// What each visitor sees on the start page: the headline, the button and the four story steps.
// demo.js swaps these in once someone says who they are. Rows are examples: [left, right, small print].
export const WHO = {
  parent: {
    title: ['Online lessons', 'from a student', 'who just learnt it.'],
    go: 'Find a tutor', page: 'parent', note: 'Online only. You set the pay.', last: 'Find the right tutor.',
    how: [['Ask', 'Subject, time and pay. Two minutes.'], ['Choose', 'Compare tutors, then pick one.'], ['Learn', 'Online, with you nearby.']],
    steps: [
      { h: 'Say what your child needs.', p: 'Subject, level, day and time. It takes about two minutes.', cap: 'Your request',
        rows: [['Primary 5 Maths', 'Online', 'Fractions and problem sums'], ['Tuesdays', '4 pm to 5 pm'], ['How long', '10 weeks']] },
      { h: 'You set the pay.', p: 'Tutors see it before they apply. We suggest a fair amount to start from.', cap: 'Pay',
        rows: [['1 hour lesson', 'S$20'], ['10 lessons', 'S$200', 'You pay after each lesson']] },
      { h: 'You choose the tutor.', p: 'Read their profile, ratings and reviews. Message them first if you like.', cap: '2 tutors applied',
        rows: [['Daniel, JC 1', '4.8 stars', 'Maths A1, 23 lessons taught'], ['Mei Ling, University', '4.6 stars', 'Maths A2, 41 lessons taught']] },
      { h: 'Every lesson is online.', p: 'Stay nearby while your child learns. Tell us if anything feels wrong.', cap: 'Next lesson',
        rows: [['Tuesday, 4 pm', 'Online'], ['After the lesson', 'Pay S$20'], ['Next week', 'Same time']] },
    ],
  },
  teach: {
    title: ['Teach what you', 'just learnt.', 'For pay or VIA hours.'],
    go: 'Sign up as a tutor', page: 'volunteer', note: 'For students aged 13 and up.', last: 'Start teaching.',
    how: [['Sign up', 'Add your photo and report card.'], ['Choose', 'Volunteering, paid lessons, or both.'], ['Teach', 'Earn VIA hours or money.']],
    steps: [
      { h: 'Two ways to teach.', p: 'One sign-up. Do either, or both.', cap: 'You choose',
        rows: [['Volunteer', 'VIA hours', 'At an organisation, for free'], ['Paid tutoring', 'Money', 'Online, for a parent']] },
      { h: "Show what you're good at.", p: 'Add your photo and report card once. Only our team sees them.', cap: 'Your results',
        rows: [['Maths', 'A1'], ['Science', 'A2'], ['Report card', 'Checked']] },
      { h: 'Get paid to teach online.', p: 'Parents post the time and the pay. You pick the lessons that suit you.', cap: 'Parents looking now',
        rows: [['Primary 5 Maths', 'S$20 a lesson', 'Tuesdays, 4 pm to 5 pm'], ['Secondary 2 Science', 'S$45 a lesson', 'Saturdays, 10 am to 11:30 am']] },
      { h: 'Or volunteer for VIA hours.', p: 'The organisation marks attendance and approves your hours.', cap: 'Your VIA hours',
        rows: [['Homework club', '2 hours'], ['Reading buddies', '1.5 hours'], ['Approved', '3.5 hours']] },
    ],
  },
  centre: {
    title: ['Student volunteers', 'for your programme,', 'free of charge.'],
    go: 'Post a role', page: 'centre', note: 'We check every organisation first.', last: 'Get student volunteers.', how: [],
    steps: [
      { h: 'Post a role.', p: 'Say what, when, and how many students you need.', cap: 'Your role',
        rows: [['P5 Maths homework club', 'Weekly'], ['Wednesdays', '3 pm to 5 pm'], ['Students needed', '4']] },
      { h: 'Choose who comes.', p: "Read each student's level and subjects, then approve. Nobody else turns up.", cap: 'Applicants',
        rows: [['Aisha, Secondary 3', 'Approved'], ['Daniel, Secondary 3', 'Approved'], ['Ryan, Poly', 'Waitlist']] },
      { h: 'Take attendance in the app.', p: 'Tap one mark for each student. No paper sheet.', cap: 'Attendance, 2 hour session',
        rows: [['Aisha', 'Present'], ['Daniel', 'Late, 30 min'], ['Mei Ling', 'Absent']] },
      { h: 'VIA hours, worked out for you.', p: 'Approve once. Students get their hours, and you can download the list.', cap: 'Hours approved',
        rows: [['Aisha', '2 hours'], ['Daniel', '1.5 hours'], ['Mei Ling', '0 hours']] },
    ],
  },
};
const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});

/** Fill the headline and the four steps for one kind of visitor. */
export function tell(who) {
  const w = WHO[who];
  document.querySelector('[data-title]').replaceChildren(...w.title.flatMap((t, i) => {
    const s = el('span', i === 2 ? 'ln hl' : 'ln', t); s.style.setProperty('--n', i); return i ? [' ', s] : [s];
  }));
  w.steps.forEach((s, i) => {
    const beat = document.getElementById(`story-${i + 2}`);
    beat.querySelector('h2').textContent = s.h;
    beat.querySelector('p').textContent = s.p;
    const fig = beat.querySelector('.peek'), ul = el('ul');
    ul.append(...s.rows.map(([l, r, small], n) => {
      const li = el('li'), a = el('span', '', l);
      if (small) a.append(el('small', '', small));
      li.style.setProperty('--i', n); li.append(a, el('strong', '', r)); return li;
    }));
    const cap = el('figcaption', '', s.cap); cap.append(el('span', '', 'Example'));
    fig.replaceChildren(cap, ul);
  });
  document.querySelectorAll('.climb li').forEach((li, i) => { if (!w.how[i]) return; li.querySelector('strong').textContent = w.how[i][0]; li.querySelector('span').textContent = w.how[i][1]; });
  document.getElementById('cta-h').textContent = w.last;
  document.querySelectorAll('.rail a').forEach((a, i) => a.setAttribute('aria-label', i ? w.steps[i - 1].h : w.title.join(' ')));
}
