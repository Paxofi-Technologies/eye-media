# Eye TV channel — guide for editors and the station

Eye TV has a scheduled channel: programmes play one after another on their own, everyone watching sees the same thing at the same moment, and live events take over when they air. Editors build the schedule in the admin area (sections 1–4); viewers watch on the public **Watch TV** page (section 5).

Who can schedule: **editors, media managers and administrators** (the *Channel schedule* menu item). Reporters cannot schedule.

## 1. Make a video ready for the channel
A video can air only when all of these are true:
1. **Approved.** Either *Approve & publish* (it is also in the public archive), or **Approve for channel only** (it airs on the channel but is not in the archive). Both buttons are in the moderation queue and on the video page.
2. **Processed** by Mux (status *ready*).
3. **Broadcast rights cleared.** On the video page, section *Broadcast rights*: choose why Eye Media may air it (original content, contributor/reporter agreement, licensed, other), an optional *valid through* date, and notes (licence reference, music used, repeats allowed). After that date it drops off the channel automatically.

To take a video off the air quickly: open it and press **Withdraw from the channel** (or *Unpublish*). Its schedule slots then play the fallback instead, and the schedule shows a warning. Viewers move off it within a minute.

## 2. Programmes and the daily timetable
Eye TV runs 24 hours. The TV day starts at **06:00** and follows the same timetable every day.

### Every day: fill the day
1. **Upload the videos.** On each video's page choose its **Eye TV programme** (for example *EYE Sports*), then approve and clear it as in section 1.
2. Open **Admin → Fill the day** and pick the date.
3. Press **Fill … empty slots**. Each slot gets the newest episode that hasn't aired. If there is none, an earlier episode is repeated. Slots marked as repeats show that day's earlier episode again, and from 00:00 the day's programmes are replayed without the news.
4. **Choose each news bulletin yourself:** pick the video in its slot and press **Save**. News is never filled for you, so an old bulletin can't go out by mistake.
5. To change any slot, pick another episode and press **Save**. *No episode* empties it.

**Good to know**
- **Ready** means a video is in place. **Needs episode** or **Choose bulletin** means nothing is chosen yet: the fallback videos play there.
- An episode shorter than its slot is followed by the fallback videos. A longer one is marked *too long* and can't be chosen (up to 30 seconds over is trimmed).
- Slots that have already started are not filled automatically.
- If you change a daytime episode after filling, check its evening repeat too.
- **A live bulletin:** create the live event for that time and add it in *Channel schedule*. If a video is already in the slot, empty the slot first.

### Now and then: change the timetable
**Admin → Daily timetable.** Each slot has a start time and runs until the next one starts, so there are never gaps or overlaps. Change times, programmes and names, tick **Remove**, or add a slot at the bottom, then **Save timetable**. The TV guide changes at once. Videos already placed on a day keep their times, so check *Fill the day* afterwards.

*What plays* in a slot:
- **New episode:** the newest episode of the programme.
- **Repeat from earlier that day:** the episode the programme showed earlier.
- **Replay the day's programmes:** everything from that day again, without the news.
- **Fallback videos:** nothing to choose; the fallback playlist plays.

### Change a programme
**Admin → Programmes.** Change the name, description, colour or place in the list, hide a programme from the public pages, or add a new one. The drawings on the 13 programme cards are part of the app; a new programme gets the Eye symbol on its colour.

## 3. Change a day by hand
*Channel schedule* → pick a date.
- **Add a programme:** choose a video. *After the last item of the day* chains it straight after the previous one (the first one starts at the on-air time). *At an exact time* pins it to that time.
- **Add a live event:** the channel switches to the event at its start time if it is on air. If the encoder is late, viewers see *Starting soon*, then the fallback.
- **↑ / ↓** swap two back-to-back items. **Remove** with *close gap* pulls the following items earlier.
- **Copy this day** to another date or a range of dates (up to 31). To repeat a week, copy each day to the same weekday next week. Live events are not copied.
- The **Heads-up** box lists gaps (the fallback will play) and items that can no longer air.
- **View channel ↗** opens the public Watch TV page so you can check what viewers see.

## 4. Hours and fallback
*Channel schedule* → **Hours & fallback**.
- **On-air hours** (Lagos time): outside them the channel shows *Off air* with the next on-air time. A scheduled item outside the hours still plays.
- **Fallback playlist:** plays in a loop for gaps and failed videos. Keep 30–60 minutes of station idents, promos and evergreen pieces here so the screen is never blank.
- **Starting soon** minutes for late live events, and an optional **Off air** message.

## 5. What viewers see
- **Menu:** Home · **● Watch TV** · Live events · TV guide · Programmes · Archive. On phones, Programmes is on the home page and in the TV guide.
- **Home page:** an *On Eye TV now* bar with what is on, until when, and what is next. It links to Watch TV (or to the TV guide when off air).
- **Watch TV** (`/tv/channel`): one tap starts the channel at the point everyone else is at. There is no skipping; pausing shows **Back to live**, which returns to the current point. When a programme ends, the next starts on its own. Below the player: *Now playing* with a progress bar, *Up next*, and what is coming next. The name of the programme is shown first, with the episode under it.
- **Screens:** *Off air* (with the time it comes back), *Starting soon* (countdown to a live event), *Eye TV selection* (the fallback playlist), *LIVE* (a live event has taken over), and a short message if a programme cannot play (the player retries).
- **Data saver** (tick box under the player, remembered on the phone): keeps video quality low to save data. Without it, quality already adapts to the connection.
- **TV guide** (`/tv/schedule`): the whole TV day from 06:00 to 06:00, with every programme, its episode once chosen, live events, and quick links to *now* and to the news. Times already past list only what was really scheduled.
- **Programmes** (`/tv/programmes`): every programme, when it is on, and its episodes that are published on the website.
- In the TV guide, the city filter shows only that city's live events. Live events also on the channel are marked *On Eye TV channel*.
- Programmes that cannot air (not cleared, expired, withdrawn) are never listed by title.

**Privacy:** videos approved for the channel only are never public files. Viewers receive a short-lived pass for the programme on air, which stops working soon after the programme ends.

## 6. Audience figures
**Admin → Channel audience** (`/admin/audience`; admins, editors and media managers) shows, for any day in Lagos time:
- **Watching now:** viewers in the last full minute (today only; figures arrive within about 15 seconds).
- **Peak viewers** and when the peak was, **total watching time** (all viewers together: minutes under an hour, then hours), and how many items had viewers.
- **Per programme:** each airing with the minutes it was watched, *viewer-minutes* (one viewer watching one minute = 1), *peak* (most viewers in any minute) and *average* (over the minutes it had viewers). Fallback items and live events are listed too.
- **Per hour:** peak viewers and viewer-minutes for each hour.

**How viewers are counted:** while the channel is actually playing and the page is on screen, the player tells the server about every 45 seconds. Each browser tab is counted once per minute, against the programme on air. Paused players, hidden tabs, off-air and *Starting soon* screens are not counted. Live events watched on their own page (not on Watch TV) are not part of these figures.

**No personal data:** the player uses a random number made for that tab, held only in the server's memory for a minute to avoid counting someone twice. The database stores counts per programme per minute and nothing else: no IP address, device or account.

## 7. On-air graphics: logo and lower thirds
**Admin → On-air graphics** (admins, editors and media managers).

**On the channel by itself:** the Eye TV logo, and *Now playing / Up next* for about 12 seconds when a programme starts (or when a viewer joins).

**Breaking news or a name on the channel:**
1. Under *New lower third* choose **Name**, **Headline** or **Breaking news** and type the wording. The small screen shows how it will look.
2. For breaking news, the second box is the moving line at the bottom. Separate items with a semicolon (;).
3. Choose how long it stays, then press **Show now**, or **Save for later** to keep it in the list.
4. Press **Hide** to take it off. Showing another one replaces the first.
5. To fix a mistake, press **Edit**, correct it and **Save correction**. It changes on viewers' screens without being hidden.

Viewers see a change within about 5 to 10 seconds. With a very large audience it can take up to 30 seconds. Everything shown or hidden is recorded in *Audit & History*.

**The logo:** on the same page, set its look, corner, size and strength, or switch it off. This applies to the channel and all live events.

**A new logo:** on the same page, under *Change the logo*:
1. **Main logo:** choose the file (SVG or PNG, made for dark backgrounds, with a transparent background), check the preview, then press **Use this logo**. It appears on the picture, on the website and in the staff area.
2. **Small symbol:** do the same with a white, square version. It appears in the red block of the lower thirds and where a video has no picture.
3. Open *Watch TV* and check it. **Back to the built-in logo** undoes the change.

Keep your logo files: the app stores only the one in use. Recordings that already have the old logo stamped in keep it. The browser-tab icon and the EyeReport site do not change with this.

**Good to know**
- Lower thirds for a live event are on that event's own page (see the *Live streaming guide*). If the channel is carrying the event, they show there too.
- **iPhone:** in Apple's full-screen player the logo and lower thirds are hidden. The **Fill screen** button on the picture keeps them.
- The graphics are not part of the video: copies sent to YouTube or Facebook, and videos in the archive, do not have them.

## Deploying this release
**This release (programmes and the daily timetable)** applies migration `0016`: two new tables (programmes and the timetable, already filled in with the line-up) and one new column on videos. Existing videos and schedule items are not changed. It also sets the channel to **24 hours**; change that in *Hours & fallback* if needed.

After the restart the TV guide shows the full timetable straight away, but nothing new plays until you do section 2. Until then the fallback videos play, so check that the fallback playlist has videos in it. If you go back to the previous release, set the on-air hours again; the added tables do no harm.

**Back up the database first** (cPanel deployment guide, Part B step 0), then upload and restart as usual. On start the app applies any missing migrations by itself (on older installs this includes `0010`, which converts older tables to InnoDB and full Unicode, `0012`, `0014` and `0015`). On a small database this takes seconds. If the site does not come back, follow *Roll back* in Part B and send `stderr.log`.
