# Installing Margin on a Mac

From the download to the first page, with everything macOS and your browser ask on the way, and why.

**You need** macOS 27 or later, on a Mac with Apple silicon. Apple menu › **About This Mac** says both: the version, and a chip whose name starts with Apple.

## 1. Get Margin

1. Download [**Margin.dmg**](https://github.com/uniboxed/margin/releases/latest/download/Margin.dmg) and open it.
2. In the window that comes up, drag Margin onto the Applications folder. Then open Margin from there. (Opened from the download, Margin shows the same window once more, and moves itself when you let go. It can only update itself from Applications.)
3. macOS says the app came from the internet and asks if you want to open it. Press **Open**. (It's signed and notarized: Apple has checked it for malicious software.)

## 2. The first start, in Margin's window

One thing is asked on each page. **Back** goes one page back, and what you picked stays picked.

1. **Welcome.** Press **Get Started**.
2. **Where are your tabs now?** Pick your browser, or press **Start Empty**. It lists the ones on your Mac. Margin brings over spaces, pinned tabs and folders from Arc, Zen, Ardia and Cra, and bookmarks from Safari, Chrome, Edge, Brave, Firefox and 12 more. Yours isn't in the list? **Any other** takes a bookmarks file. Passwords, sign-ins, cards and history are never read, and nothing is sent over the network.
   macOS keeps some browsers' files private. Then a window opens at the right folder: press **Allow**.
3. **What came over.** Look it through, and take it out again if it isn't right.
4. **Pick a look.** You can change it later, for each space.
5. **Let pages open here.** The steps for your browser come first, then macOS's permission. Margin ticks each one off by itself. They're explained below. With Safari two more follow, for a better fit. You can skip them.
6. **You're all set.** Want links from Mail or Messages to open in Margin? Press **Use Margin**, and macOS asks you to confirm. You don't have to. Then press **Start Browsing**.

## 3. Your browser

Margin's extension tells the app which tabs there are, and opens and closes them. It asks for every website because you can open any of them in Margin.

### Safari

1. Press **Open Safari's Extensions** and tick **Margin**. Safari asks about new windows and tabs: press **Use for New Windows and Tabs**.
2. Choose Margin in that list, press **Edit Websites…**, and set it to **Allow** on every website. Safari warns that the extension can read pages: every extension with this access gets that warning.
3. If you use several Safari profiles, turn Margin on in each one you want in Margin.
4. Press **Use Compact**. Safari's tabs and address share one thin bar then, so your pages get more room. By hand: Safari › Settings › Tabs › Tab layout.
5. Press **Use Margin**, if you chose Not Now before. New windows and tabs in Safari start with Margin then. By hand: Safari › Settings › General, **New windows open with** and **New tabs open with**.

Steps 4 and 5 are up to you. Margin needs macOS's permission below to set them, so they come last.

### Chrome, Edge and Brave

Margin knows whether the Chrome Web Store has a version that works with this one, and its steps show the way that fits.

**From the store:** press **Open Chrome Web Store**. Margin's page opens in that browser. Press **Add to Chrome**, **Get** (Edge) or
**Add to Brave**, then **Add extension**. If Edge asks about other stores first, allow them. The browser may ask about your new tab
page later. Keep Margin's.

**From Margin's folder,** while the store has only an older version:

1. Press **Open Both**. The browser's extensions page opens, and a folder named Margin beside it.
2. Turn on **Developer mode** in the corner of that page.
3. Drag the **Margin** folder onto the page. If that does nothing, press **Load unpacked** and choose the folder.
4. Leave the folder where it is: the browser reads it from there each time.
5. The browser may ask about your new tab page later. Keep Margin's.

If you already use the folder, keep it: it works the same, and Margin goes on showing the steps for it.

### Firefox (early)

It works, and few people have used it yet. You need Firefox 140 or later.

1. In Margin, choose Firefox and press **Get It in Firefox**, or open the [latest release](https://github.com/uniboxed/margin/releases/latest) in Firefox yourself. Press the file that ends in **firefox-extension.xpi**. Mozilla has signed it.
2. Firefox asks whether GitHub may install an add-on. Allow it, then press **Add**. Firefox says the add-on collects browsing activity and website content: it hands them to Margin on this Mac. What Margin sends online, and when, is on the [privacy page](../PRIVACY.md).
3. Go back to Margin. If Settings › Browsers says it couldn't connect to Firefox, press **Try Again**.

Good to know:

- **It updates by itself.** Firefox looks for a new version about once a day, and takes one only with Mozilla's signature.
- Firefox has an icon in the Dock while its pages are open in Margin.
- **Open Link in New Tab** in Firefox's own menu opens a window behind Margin's.

### If the browser is already open

Margin asks you to quit it once, and opens it again inside Margin. Finish downloads and anything you're typing first. Private windows are lost.

## 4. macOS's permission

Margin puts your browser's windows and your apps inside its own window, and presses their buttons for you. macOS asks for your word before any app may do that. Press **Open System Settings**:

| Your macOS | It's called | What to do |
|---|---|---|
| 27.3 or later | System & App Protection Override | Press **+** and choose Margin. Choose **Override System Protections**. Press **OK** beside each line, then **Allow**. Enter your password or use Touch ID. |
| 27.0 to 27.2 | Device Control and Data Access | Turn on the switch beside Margin. |

What Margin sees this way stays on your Mac. We don’t collect it, and it isn’t sent to anyone.

The name on 27.3 sounds alarming. macOS 27.3 keeps its ordinary Accessibility list for screen readers and voice control, and has every other app that controls windows added here. You can take it back in the same place at any time.

## 5. The first page

Press **⌘T**, type a site and press Return.

## What else may ask

| What | When | Why | Needed? |
|---|---|---|---|
| Margin can run in the background | After the first start | A small helper starts Margin when your browser opens | No. Turn it off on the last page of the first start, or in System Settings › General › Login Items. |
| Margin as the default browser | When you press Use Margin, or turn it on in Settings › Browsing | Links from other apps open in Margin | No |
| Full Disk Access | Never by itself | Shows your Safari profiles by their names | No |
| Your Downloads folder | When you press Show My Downloads | Lists your downloads in the Library | No |
| Calendars | When you press Show calendar | Shows today's and tomorrow's events in the Brief | No |
| Margin in private windows | In your browser's own settings | Shows a private page's title in Margin's sidebar | No |
| An AI for Ask (beta) | When you choose one | Ask sends your question to the AI you picked | No |

## New versions

Margin looks for a new version by itself and downloads it while you use it. Nothing restarts on its own. Once it’s ready,
Margin says so once:

- **Restart to Update** quits Margin and opens the new one, with your windows on their spaces.
- **Later** leaves you alone. The new version is in place the next time Margin starts.

Until then a small card in the sidebar has the same button. Its **i** opens what’s new in that version, and its cross puts the card
away for a day.

To look yourself, choose **Check for Updates…** in the Margin menu. In Settings › Apps & Startup you see the version you have and
what’s new in it, and choose:

- **Stable** or **Nightly**. Nightly is a build of the newest work, each night there is some. Things may break in it. Back on
  Stable, Margin stays on the version it has until a stable one is newer.
- Whether a new version is downloaded by itself.

Margin.app has to be in a folder it can be replaced in. Opened from Downloads or from a disk image, it offers to move itself to
Applications.

**Coming from 0.1.0:** it can’t update itself. Download the new one, quit Margin, and put it in place of the old one in
Applications. Your spaces and settings stay.

## Taking Margin off again

1. Quit Margin and move Margin.app to the Trash.
2. Remove Margin from your browser's extensions.
3. In System Settings, take Margin out of the permission above.
4. Your spaces and settings are in `~/Library/Application Support/Margin`. Delete that folder if you don't want them any more.

Your browser, its logins, bookmarks and extensions stay as they were.
