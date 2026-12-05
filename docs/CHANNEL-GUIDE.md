# Eye TV channel — editor's guide (phase A: scheduling)

Eye TV now has a scheduled channel: programmes play one after another on their own, everyone watching sees the same thing, and live events take over when they air. This release adds the **admin side**. The public *Watch Eye TV* page comes in the next release.

Who can do this: **editors, media managers and administrators** (the new *Channel schedule* menu item). Reporters cannot schedule.

## 1. Make a video ready for the channel
A video can air only when all of these are true:
1. **Approved.** Either *Approve & publish* (it is also in the public archive), or the new **Approve for channel only** (it airs on the channel but is not in the archive). Both buttons are in the moderation queue and on the video page.
2. **Processed** by Mux (status *ready*).
3. **Broadcast rights cleared.** On the video page, section *Broadcast rights*: choose why Eye Media may air it (original content, contributor/reporter agreement, licensed, other), an optional *valid through* date, and notes (licence reference, music used, repeats allowed). After that date it drops off the channel automatically.

To take a video off the air quickly: open it and press **Withdraw from the channel** (or *Unpublish*). Its schedule slots then play the fallback instead, and the schedule shows a warning.

## 2. Build a day
*Channel schedule* → pick a date.
- **Add a programme:** choose a video. *After the last item of the day* chains it straight after the previous one (the first one starts at the on-air time). *At an exact time* pins it to that time.
- **Add a live event:** the channel switches to the event at its start time if it is on air. If the encoder is late, viewers see *Starting soon*, then the fallback.
- **↑ / ↓** swap two back-to-back items. **Remove** with *close gap* pulls the following items earlier.
- **Copy this day** to another date or a range of dates (up to 31). To repeat a week, copy each day to the same weekday next week. Live events are not copied.
- The **Heads-up** box lists gaps (the fallback will play) and items that can no longer air.

## 3. Hours and fallback
*Channel schedule* → **Hours & fallback**.
- **On-air hours** (Lagos time): outside them the channel shows *Off air* with the next programme time. A scheduled item outside the hours still plays.
- **Fallback playlist:** plays in a loop for gaps and failed videos. Keep 30–60 minutes of station idents, promos and evergreen pieces here so the screen is never blank.
- **Starting soon** minutes for late live events, and an optional **Off air** message.

## Deploying this release
Upload and restart as usual (cPanel deployment guide, Part B). The app applies migration `0009` on start: it adds the channel tables and clearance fields and creates the Eye TV channel. Nothing existing is changed. The release also includes the security update to Next.js 16.4.6.
