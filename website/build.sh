#!/bin/sh
# Static demo build: copy the pages and assets into dist/.
# (Vercel limits buildCommand to 256 characters, so the file list lives here.)
set -e
mkdir -p dist
cp -r index.html volunteer.html centre.html roles.html chat.html chat.css chat.js chat-filter.js \
  demo.css demo.js join.js post.js orgcal.js attendance.js absence.js hours.js via.js consent.js portfolio.html portfolio.js record.js record.css guidelines-students.html safety.html upload.js roles.js roles-boot.js roles-live.js live.js volunteer-live.js applicants.js signups.js org-live.js \
  parent.html parent.js lessons.html lessons.js tuition.js tutors.js story.js \
  account.html account.js account.css vendor img model assets dist/
