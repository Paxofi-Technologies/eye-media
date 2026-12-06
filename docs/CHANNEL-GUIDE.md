# Eye TV channel — guide for editors and the station

Eye TV has a scheduled channel: programmes play one after another on their own, everyone watching sees the same thing at the same moment, and live events take over when they air. Editors build the schedule in the admin area (sections 1–3); viewers watch on the public **Watch TV** page (section 4).

Who can schedule: **editors, media managers and administrators** (the *Channel schedule* menu item). Reporters cannot schedule.

## 1. Make a video ready for the channel
A video can air only when all of these are true:
1. **Approved.** Either *Approve & publish* (it is also in the public archive), or **Approve for channel only** (it airs on the channel but is not in the archive). Both buttons are in the moderation queue and on the video page.
2. **Processed** by Mux (status *ready*).
3. **Broadcast rights cleared.** On the video page, section *Broadcast rights*: choose why Eye Media may air it (original content, contributor/reporter agreement, licensed, other), an optional *valid through* date, and notes (licence reference, music used, repeats allowed). After that date it drops off the channel automatically.

To take a video off the air quickly: open it and press **Withdraw from the channel** (or *Unpublish*). Its schedule slots then play the fallback instead, and the schedule shows a warning. Viewers move off it within a minute.

## 2. Build a day
*Channel schedule* → pick a date.
- **Add a programme:** choose a video. *After the last item of the day* chains it straight after the previous one (the first one starts at the on-air time). *At an exact time* pins it to that time.
- **Add a live event:** the channel switches to the event at its start time if it is on air. If the encoder is late, viewers see *Starting soon*, then the fallback.
- **↑ / ↓** swap two back-to-back items. **Remove** with *close gap* pulls the following items earlier.
- **Copy this day** to another date or a range of dates (up to 31). To repeat a week, copy each day to the same weekday next week. Live events are not copied.
- The **Heads-up** box lists gaps (the fallback will play) and items that can no longer air.
- **View channel ↗** opens the public Watch TV page so you can check what viewers see.

## 3. Hours and fallback
*Channel schedule* → **Hours & fallback**.
- **On-air hours** (Lagos time): outside them the channel shows *Off air* with the next on-air time. A scheduled item outside the hours still plays.
- **Fallback playlist:** plays in a loop for gaps and failed videos. Keep 30–60 minutes of station idents, promos and evergreen pieces here so the screen is never blank.
- **Starting soon** minutes for late live events, and an optional **Off air** message.

## 4. What viewers see
- **Menu:** Home · **● Watch TV** · Live events · TV guide · Archive. On phones the logo is the home link.
- **Home page:** an *On Eye TV now* bar with what is on, until when, and what is next. It links to Watch TV (or to the TV guide when off air).
- **Watch TV** (`/tv/channel`): one tap starts the channel at the point everyone else is at. There is no skipping; pausing shows **Back to live**, which returns to the current point. When a programme ends, the next starts on its own. Below the player: *Now playing* with a progress bar, *Up next*, and today's schedule with the current item marked.
- **Screens:** *Off air* (with the time it comes back), *Starting soon* (countdown to a live event), *Eye TV selection* (the fallback playlist), *LIVE* (a live event has taken over), and a short message if a programme cannot play (the player retries).
- **Data saver** (tick box under the player, remembered on the phone): keeps video quality low to save data. Without it, quality already adapts to the connection.
- **TV guide** (`/tv/schedule`): each day's programmes and live events together in time order, with a red *Now* line on today. The city filter shows only that city's live events. Live events also on the channel are marked *On Eye TV channel*.
- Programmes that cannot air (not cleared, expired, withdrawn) are listed as *Eye TV selection*, never by title.

**Privacy:** videos approved for the channel only are never public files. Viewers receive a short-lived pass for the programme on air, which stops working soon after the programme ends.

## 5. Audience figures
**Admin → Channel audience** (`/admin/audience`; admins, editors and media managers) shows, for any day in Lagos time:
- **Watching now:** viewers in the last full minute (today only; figures arrive within about 15 seconds).
- **Peak viewers** and when the peak was, **total watching time** (all viewers together: minutes under an hour, then hours), and how many items had viewers.
- **Per programme:** each airing with the minutes it was watched, *viewer-minutes* (one viewer watching one minute = 1), *peak* (most viewers in any minute) and *average* (over the minutes it had viewers). Fallback items and live events are listed too.
- **Per hour:** peak viewers and viewer-minutes for each hour.

**How viewers are counted:** while the channel is actually playing and the page is on screen, the player tells the server about every 45 seconds. Each browser tab is counted once per minute, against the programme on air. Paused players, hidden tabs, off-air and *Starting soon* screens are not counted. Live events watched on their own page (not on Watch TV) are not part of these figures.

**No personal data:** the player uses a random number made for that tab, held only in the server's memory for a minute to avoid counting someone twice. The database stores counts per programme per minute and nothing else: no IP address, device or account.

## Deploying this release
**Back up the database first** (cPanel deployment guide, Part B step 0), then upload and restart as usual. On start the app applies migration `0012` (a new `channel_viewing` table for audience figures; nothing else changes) and, on older installs, migration `0010`: it converts the older tables to the modern MySQL table type (InnoDB) and to full Unicode (utf8mb4), so text such as arrows, accents and emoji is stored correctly from now on. Text that was already saved as `?` stays as `?`. On a small database this takes seconds. If the site does not come back, follow *Roll back* in Part B and send `stderr.log`.
