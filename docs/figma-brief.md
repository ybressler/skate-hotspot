Skate Hotspot: product brief

WHAT IT IS
Skate Hotspot is a responsive web app that helps inline speed skaters fix painful skates. It is built around one boot, the Bont Eclipse. A skater shows where it hurts, and the app works out why and tells them the single next change to make, such as moving the frame 1 mm, stretching one spot of the shell, changing the lacing, adding arch support, or fixing a technique habit. It then follows them through the process until the pain is gone.

WHO IT'S FOR
- Club and racing skaters who own the boot and fit it themselves.
- Coaches and skate-shop fitters helping someone else.
Most use happens on a phone at the rink or in the garage, often with a skate in one hand. Desktop is for longer sessions and for coaches.

THE PROBLEM
Fitting a carbon race boot is trial and error. The advice is scattered across manufacturer PDFs, coach blogs and forums, and much of it contradicts. Skaters change several things at once, can't tell what helped, and sometimes make irreversible changes, like stretching the shell, when a free one, like lacing, would have worked.

CORE CAPABILITIES

1. Pinpoint the pain
- The skater marks where it hurts on an accurate, to-scale representation of the boot and frame, using 18 anatomical spots, separately for the left and right skate.
- For each spot they say what it feels like (pressure, sharp, numb, burning, rubbing, cramp), how bad it is (3 levels) and when it happens (standing still, straights, corners, push-off, and how soon it starts).
- Marking must be fast and forgiving: tap to add, tap again to remove, edit any time.

2. Describe the skate and foot
Optional questions sharpen the diagnosis:
- boot size, checked against Bont's size chart;
- foot length and width;
- arch and instep;
- known bumps;
- molding history and lacing;
- insole and socks;
- simple self-tests, such as which way the skate tips when the skater stands relaxed on it;
- technique observations from a coach.

Frame position is set in millimetres at each mount, and the representation shows where the frame line points relative to the toes. Answers are never required. The app shows how complete the picture is and asks only the few questions that would most change the result.

3. Diagnose with reasons
- A rules engine ranks the likely causes, labelled Very likely, Likely or Possible.
- Every cause explains the mechanism in plain words, lists the evidence for and against it, and cites graded sources.
- The same answers always give the same result; this is not a black box.
- Symptoms that need a clinician raise a clear medical flag.

4. One change at a time
- The app recommends a single next change, chosen as the cheapest plausible fix, in professional fitting order: check size, then free and reversible changes, heat-molding, frame position, stretching one spot, and technique.
- Each change comes with:
  - step-by-step instructions;
  - whether it's reversible;
  - how long it takes;
  - cautions, such as warranty risks;
  - for frame moves, the exact millimetres to move.
- The full plan sits behind it, in order.

5. Close the loop
- The skater taps "I've made this change". The app updates their setup, asks them to re-test where relevant, and logs the change with a date.
- After skating, they update their marks and the diagnosis moves on to the next most likely cause.
- A plain-text summary can be copied to share with a coach.

6. See the motion (3D)
- An animated 3D skater in a speed-skating tuck, wearing the skates, simulates the stroke.
- It shows good form and common faults:
  - ankle collapsing inward;
  - rolling outward;
  - pushing off the toes;
  - sitting back;
  - skating upright;
  - knees falling inward;
  - cornering crossovers.
- Live data sits around the figure: knee angle, edge angle, weight on each foot, and stroke phase. Glowing hot spots show where each form loads the boot as it moves.
- The skater's own pain marks appear on the 3D skates.
- The app ranks which forms would explain their marks and links back to the diagnosis.
- The user can play, pause, scrub, change speed and orbit the camera.

7. Contribute data
- Skaters can share their marks, what they think caused the pain, a short optional note, and whether each change helped. Whether a change helped is the most valuable part.
- Privacy is explicit:
  - no name or email;
  - rounded measurements and month-level dates;
  - a preview of exactly what gets sent;
  - consent checkboxes;
  - contributors can update or delete their entries.
- The owner gets an aggregate view of the most common pain spots, causes, and which fixes actually worked, plus an export. Over time this data will calibrate the diagnosis.

KEY STATES
- First run opens on a labelled example fitting, so the value is visible immediately, with one tap to start fresh.
- Empty states (no marks yet) and partial information.
- A medical warning.
- "Change recorded" confirmation.
- Loading and offline.
- A view-only visitor who can't contribute.

PRINCIPLES
- Trust through transparency: show the reasoning, the evidence and the source behind every recommendation.
- Precision: real units (mm, degrees, Bont sizes) and accurate proportions.
- Calm and technical, like a boot-fitter's workbench, not a sports-marketing site.
- Phone first. Touch targets suit cold hands at a rink, and the layout works in light and dark.
- Never rely on colour alone. Pain severity uses a heat scale (amber to red) plus a second cue such as size or a label.

CONSTRAINTS
- This is a fitting aid, not medical advice. The app is not affiliated with Bont.
- The 3D simulation is illustrative, not motion capture, and must say so.
- Shared data must never carry personal details.

SUCCESS LOOKS LIKE
- A skater goes from "it hurts here" to a concrete, safe next step in under two minutes.
- Fewer irreversible modifications made early.
- Reported pain falls across logged changes.
- A growing set of contributed outcomes that shows which fixes work.
