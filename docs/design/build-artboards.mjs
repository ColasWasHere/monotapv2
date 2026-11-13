import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ArrowUpRight, ArrowRight, ShieldCheck, Phone, LockKeyhole, UsersRound, Home, Settings, Plus, Check, Pencil, Trash2, BookUser, Smartphone, X, ChevronLeft, Star, Wifi, Mail, Eye } from 'lucide-react';

// Shared scene data produces both SVG artwork and a native editable Figma import.
const out = path.dirname(fileURLToPath(import.meta.url));
const C = { ivory: '#F5F5F0', ink: '#202722', green: '#427B54', lime: '#EAF0DD', muted: '#687268', white: '#FFFFFF', border: '#DEE3D8', darkGreen: '#315F40', red: '#A93D32' };
const icons = { ArrowUpRight, ArrowRight, ShieldCheck, Phone, LockKeyhole, UsersRound, Home, Settings, Plus, Check, Pencil, Trash2, BookUser, Smartphone, X, ChevronLeft, Star, Wifi, Mail, Eye };
const font = (await fs.readFile(path.join(out, '../../public/fonts/manrope.woff2'))).toString('base64');
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const r = (x, y, width, height, fill, radius = 0, stroke = null, opacity = 1) => ({ kind: 'rect', x, y, width, height, fill, radius, stroke, opacity });
const c = (x, y, radius, fill, stroke = null, opacity = 1) => ({ kind: 'circle', x: x - radius, y: y - radius, width: radius * 2, height: radius * 2, fill, stroke, opacity });
const t = (x, y, text, size = 16, weight = 400, fill = C.ink, lineHeight = size * 1.5, spacing = 0) => ({ kind: 'text', x, y, text, size, weight, fill, lineHeight, spacing });
const i = (name, x, y, size = 20, color = C.ink) => ({ kind: 'icon', name, x, y, size, svg: renderToStaticMarkup(React.createElement(icons[name], { width: size, height: size, stroke: color, strokeWidth: 1.8 })) });
const g = (name, x, y, width, height, children, rotation = 0, clipRadius = null) => ({ kind: 'group', name, x, y, width, height, children, rotation, clipRadius });
const brand = (x, y, scale = 1) => g('Brand / monotap.', x, y, 170 * scale, 34 * scale, [i('ArrowUpRight', 0, 1, 29 * scale, C.green), t(36 * scale, 25 * scale, 'monotap.', 26 * scale, 800, C.ink, 32 * scale)]);
const button = (x, y, width, label, { fill = C.ink, color = C.ivory, icon = 'ArrowUpRight', height = 52, border = null } = {}) => g(`Button / ${label}`, x, y, width, height, [r(0, 0, width, height, fill, height / 2, border), t(22, height / 2 + 5, label, 14, 700, color, 20), ...(icon ? [i(icon, width - 42, height / 2 - 10, 20, color)] : [])]);
const pill = (x, y, width, label, fill = C.lime, color = C.green) => g(`Badge / ${label}`, x, y, width, 28, [r(0, 0, width, 28, fill, 14), t(12, 19, label, 10, 700, color, 14)]);
const eyebrow = (x, y, label, color = C.green) => t(x, y, label, 10, 700, color, 15, 1.4);
const note = (x, y, width, text) => g('Safety context', x, y, width, 45, [t(0, 12, text, 11, 400, C.muted, 17)]);
const scenes = [];
const scene = (name, filename, width, height, children) => scenes.push({ name, filename, width, height, children });
// Static references approximate glass with translucent surfaces. The app uses backdrop blur.
const glass = (width, height, radius = 22, opacity = .76) => r(0, 0, width, height, C.white, radius, C.border, opacity);

function mobileHeader() { return g('Mobile header', 24, 28, 342, 36, [brand(0, 0, .82), c(208, 17, 3, C.green), t(217, 21, 'Ready to personalize', 10, 600, C.muted)]); }
function mobileNav(active, y) {
  return g('Bottom navigation', 0, y, 390, 86, [r(0, 0, 390, 86, C.ivory), r(0, 0, 390, 1, C.border), ...[['Dashboard', 'Home', 65], ['My contacts', 'UsersRound', 195], ['Settings', 'Settings', 325]].flatMap(([label, icon, x]) => [ ...(label === active ? [r(x - 38, 9, 76, 54, C.lime, 18)] : []), i(icon, x - 11, 16, 22, label === active ? C.green : C.muted), t(x - (label.length * 2.6), 54, label, 10, 600, label === active ? C.green : C.muted)]), r(147, 74, 96, 4, C.ink, 2)]);
}
function mobileContact(y, { details = false } = {}) {
  return g('Contact / Trusted contact', 24, y, 342, details ? 168 : 90, [glass(342, details ? 168 : 90), c(37, 37, 21, C.lime), t(30, 44, 'T', 18, 700, C.green), t(70, 31, 'Trusted contact', 15, 700), t(70, 53, '0967 026 0645', 13, 400, C.muted), ...(details ? [t(70, 73, 'Default contact', 11, 400, C.muted), pill(18, 98, 133, 'One-tap contact'), c(224, 113, 18, C.lime), i('Phone', 215, 104, 18, C.green), c(271, 113, 18, C.ivory), i('Pencil', 262, 104, 18), c(318, 113, 18, C.ivory), i('Trash2', 309, 104, 18, '#A7ADA5')] : [c(308, 43, 20, C.lime), i('Phone', 298, 33, 20, C.green), t(70, 75, 'ONE-TAP', 8, 700, C.green, 12, .7)])]);
}
function mobileCallPanel(y) {
  return g('Call panel', 24, y, 342, 328, [r(0, 0, 342, 328, C.green, 28), c(310, 13, 88, null, '#5E956C', .8), c(310, 13, 119, null, '#5E956C', .5), eyebrow(24, 35, 'YOUR ONE-TAP CONTACT', C.lime), t(24, 80, 'Trusted contact', 27, 800, C.ivory, 34), t(24, 111, '0967 026 0645', 23, 500, C.ivory, 30), t(24, 140, 'Default contact', 12, 400, '#DDE8D8'), t(24, 178, 'Edit contact', 12, 700, C.ivory), i('ArrowUpRight', 105, 162, 18, C.ivory), button(22, 200, 298, 'Call contact', { fill: C.ivory, color: C.green, icon: 'Phone', height: 58 }), t(61, 283, "Opens your phone's dialer.", 11, 400, '#E4EDDC', 17), t(106, 300, 'You confirm the call.', 11, 400, '#E4EDDC', 17)], 0, 28);
}
function sidebar() {
  return g('Desktop sidebar', 0, 0, 264, 1050, [r(0, 0, 264, 1050, '#EFF1E8', 0, null, .85), brand(30, 38, .9), t(35, 109, 'A little peace of mind.', 12, 400, C.muted), r(24, 155, 216, 52, C.lime, 16), i('Home', 44, 172, 20, C.green), t(78, 187, 'Dashboard', 14, 700, C.green), i('UsersRound', 44, 237, 20, C.muted), t(78, 252, 'My contacts', 14, 600, C.muted), i('Settings', 44, 302, 20, C.muted), t(78, 317, 'Settings', 14, 600, C.muted), i('ShieldCheck', 35, 819, 24, C.green), t(35, 876, 'Your people.\nYour device.', 21, 800, C.ink, 27), t(35, 919, 'Contacts stay here.', 12, 400, C.muted), t(35, 991, 'About Monotap', 12, 600, C.muted), i('ArrowUpRight', 181, 975, 18, C.muted)]);
}
function phoneMock(x, y, rotation = 0, scale = 1) {
  return g('Interactive phone preview', x, y, 326 * scale, 640 * scale, [g('Phone / content', 0, 0, 326, 640, [r(-7, -7, 340, 654, C.ink, 47), r(0, 0, 326, 640, C.green, 40), r(108, 14, 110, 20, C.ink, 12), t(25, 33, '9:41', 11, 700, C.ivory), i('Wifi', 270, 22, 14, C.ivory), r(291, 27, 12, 6, C.ivory, 2), g('Phone brand', 23, 67, 160, 35, [i('ArrowUpRight', 0, 0, 24, C.lime), t(30, 21, 'monotap.', 22, 800, C.ivory)]), t(23, 153, "You're one\ntap away.", 37, 800, C.ivory, 44), t(24, 259, 'Keep your trusted person close.', 11, 400, '#DDE8D8'), r(20, 291, 286, 257, C.ivory, 25), eyebrow(41, 323, 'YOUR ONE-TAP CONTACT'), t(41, 359, 'Trusted contact', 20, 800), t(41, 391, '0967 026 0645', 19, 500), t(41, 417, 'Your go-to person', 11, 400, C.muted), button(39, 450, 248, 'Call contact', { fill: C.green, color: C.ivory, icon: 'Phone', height: 53 }), t(52, 526, "Opens your phone's dialer.", 10, 400, C.muted), i('ShieldCheck', 28, 580, 18, C.lime), t(54, 594, 'Your people. Within reach.', 11, 500, C.ivory), r(112, 621, 104, 4, C.ivory, 2)])], rotation);
}

scene('01 / Website / Desktop', 'landing-desktop', 1440, 2680, [
  g('Website header', 130, 36, 1180, 60, [brand(0, 5), t(687, 29, 'How it works', 13, 600), t(820, 29, 'Your privacy', 13, 600), button(1008, 0, 172, 'Get the app', { height: 48 })]),
  g('Hero / reassurance', 130, 158, 1180, 713, [t(0, 137, 'A little tap.', 76, 800, C.ink, 82), t(0, 220, 'A lot of peace\nof mind.', 76, 800, C.green, 82), t(0, 392, 'Your trusted person, one tap away. A simple\nemergency contact app that stays on your device.', 17, 400, C.muted, 29), button(0, 461, 211, 'Open Monotap'), t(241, 494, 'See how it works', 13, 700), i('ArrowRight', 368, 478, 20), i('LockKeyhole', 0, 559, 16, C.green), t(27, 572, 'No account. No tracking. Just your people.', 12, 400, C.muted), r(656, 30, 474, 558, C.lime, 90), phoneMock(732, 17, -8), g('Floating reassurance', 657, 554, 276, 68, [r(0, 0, 276, 68, C.white, 22, C.border), i('ShieldCheck', 22, 20, 26, C.green), t(63, 30, 'Your person.', 13, 700), t(63, 49, 'Within reach.', 12, 400, C.muted)]), t(1000, 605, 'A little reassurance.', 12, 600, C.green)]),
  g('Promise strip', 130, 898, 1180, 108, [r(0, 0, 1180, 1, C.border), r(0, 107, 1180, 1, C.border), ...[['Phone', 'One tap to your trusted contact.', 5], ['LockKeyhole', 'No sign-up. Ever.', 460], ['ShieldCheck', 'Everyday peace of mind.', 830]].flatMap(([icon, label, x]) => [i(icon, x, 42, 24, C.green), t(x + 38, 60, label, 13, 600)])]),
  g('How it works', 130, 1124, 1180, 409, [eyebrow(0, 0, 'A SMALL SETUP. A BIG COMFORT.'), t(0, 67, 'Simple from the start.', 46, 800), ...[['01', 'Choose your person.', 'A parent, a friend, someone you trust.\nPick from your phone or enter a number.', 0, 'UsersRound'], ['02', 'Make it yours.', 'Set your one-tap contact. Your details\nstay on this device, ready when you are.', 411, 'Pencil'], ['03', 'Tap when you need them.', 'Open your dialer in a tap. You stay\nin control and confirm the call.', 822, 'Phone']].map(([num, heading, body, x, icon]) => g(`Step ${num}`, x, 131, 358, 254, [r(0, 0, 358, 254, x === 411 ? C.lime : '#ECEFE6', 26), t(25, 35, num, 12, 700, C.green), i(icon, 294, 22, 29, C.green), t(25, 131, heading, 21, 800), t(25, 170, body, 13, 400, C.muted, 23)]))]),
  g('Privacy', 130, 1679, 1180, 375, [r(0, 0, 1180, 375, '#EAF0DD', 35), eyebrow(48, 53, 'PRIVACY, BY DEFAULT.'), t(48, 135, 'Your people.\nYour device.', 55, 800, C.ink, 64), t(48, 284, 'A little less online. A little more peace of mind.', 14, 400, C.muted), ...[['LockKeyhole', 'No account.', 'Just open it and make it yours.'], ['UsersRound', 'Local contacts.', 'Only the person you choose is imported.'], ['ShieldCheck', 'You stay in control.', "Monotap doesn't sync contacts.\nDevice or browser backups may include app data."]].map(([icon, heading, body], index) => g(heading, 626, 49 + 91 * index, 480, 80, [i(icon, 0, 9, 25, C.green), t(48, 26, heading, 17, 800), t(48, 51, body, 13, 400, C.muted, 20), ...(index < 2 ? [r(48, 79, 418, 1, '#D8DFCF')] : [])]))]),
  g('Get Monotap', 130, 2190, 1180, 231, [eyebrow(0, 0, 'TAKE YOUR LITTLE SAFETY NET WITH YOU.'), t(0, 67, 'A little reassurance,\nwherever you go.', 43, 800, C.ink, 53), button(915, 42, 265, 'Get Monotap'), t(920, 120, 'Web app · Android · iPhone web app', 12, 400, C.muted)]),
  g('Website footer', 130, 2502, 1180, 144, [r(0, 0, 1180, 1, C.border), brand(0, 36, .8), t(0, 110, 'A little tap. A lot of peace of mind.', 12, 400, C.muted), t(432, 62, 'Monotap calls a trusted contact. For immediate danger,\ncall your local emergency services.', 12, 400, C.muted, 22), t(1055, 64, 'Open app', 13, 700), i('ArrowUpRight', 1145, 48, 19)])
]);

scene('02 / Web app / Dashboard', 'dashboard-desktop', 1440, 1050, [
  sidebar(),
  g('Dashboard content', 328, 70, 1048, 931, [eyebrow(0, 0, 'YOUR LITTLE SAFETY NET'), t(0, 65, "You're one tap away.", 44, 800), t(0, 101, 'Keep your trusted person close.', 15, 400, C.muted), c(852, 58, 3, C.green), t(865, 63, 'Ready to personalize', 12, 600, C.muted),
    g('Call panel', 0, 149, 1048, 318, [r(0, 0, 1048, 318, C.green, 32), c(572, 100, 106, null, '#5E956C', .7), c(572, 100, 145, null, '#5E956C', .5), eyebrow(36, 47, 'YOUR ONE-TAP CONTACT', C.lime), t(36, 114, 'Trusted contact', 40, 800, C.ivory, 50), t(36, 159, '0967 026 0645', 31, 500, C.ivory), t(36, 192, 'Default contact', 13, 400, '#DDE8D8'), t(36, 265, 'Edit contact', 13, 700, C.ivory), i('ArrowUpRight', 126, 249, 20, C.ivory), button(709, 104, 296, 'Call contact', { fill: C.ivory, color: C.green, icon: 'Phone', height: 70 }), t(751, 206, "Opens your phone's dialer.\nYou confirm the call.", 12, 400, '#E4EDDC', 20)], 0, 32),
    i('ShieldCheck', 0, 490, 22, C.green), t(34, 507, 'Take a breath. Your people are within reach.', 13, 500, C.muted), t(0, 582, 'Your circle', 25, 800), t(0, 609, 'A few familiar people, always close by.', 13, 400, C.muted), t(949, 585, 'View all', 12, 700), i('ArrowRight', 1028, 568, 20),
    g('Contact / Trusted contact', 0, 643, 1048, 90, [r(0, 0, 1048, 90, C.white, 22, C.border), c(43, 45, 24, C.lime), t(36, 52, 'T', 20, 700, C.green), t(84, 38, 'Trusted contact', 15, 700), t(84, 61, '0967 026 0645', 13, 400, C.muted), pill(844, 31, 82, 'One-tap'), c(997, 45, 23, C.lime), i('Phone', 986, 34, 22, C.green)]),
    g('Add contact action', 0, 752, 1048, 61, [r(0, 0, 1048, 61, null, 20, C.border), i('Plus', 27, 20, 21, C.green), t(62, 39, 'Add a trusted contact', 13, 700, C.green)]), i('UsersRound', 0, 850, 25, C.green), t(39, 866, 'Made for your everyday.', 14, 700), t(39, 891, 'No sign-up. No contact uploads. Just a simpler way to reach someone.', 12, 400, C.muted), note(0, 926, 1048, 'Monotap calls a trusted contact. For immediate danger, call your local emergency services.')])
]);

scene('03 / Mobile app / Dashboard', 'dashboard-mobile', 390, 1010, [
  mobileHeader(), g('Dashboard heading', 24, 110, 342, 104, [eyebrow(0, 0, 'YOUR LITTLE SAFETY NET'), t(0, 43, "You're one tap\naway.", 33, 800, C.ink, 39), t(0, 109, 'Keep your trusted person close.', 13, 400, C.muted)]), mobileCallPanel(252),
  i('ShieldCheck', 25, 605, 19, C.green), t(54, 619, 'Take a breath. Your people are within reach.', 10, 500, C.muted), t(24, 670, 'Your circle', 23, 800), t(24, 694, 'A few familiar people, always close by.', 11, 400, C.muted), t(304, 669, 'View all', 11, 700, C.green), mobileContact(716), g('Add contact action', 24, 819, 342, 52, [r(0, 0, 342, 52, null, 18, C.border), i('Plus', 19, 16, 20, C.green), t(51, 32, 'Add a trusted contact', 12, 700, C.green)]), note(24, 887, 342, 'For immediate danger, call your local emergency services.'), mobileNav('Dashboard', 924)
]);

scene('04 / Mobile app / Introduction', 'onboarding-mobile', 390, 957, [
  brand(24, 30, .85), t(282, 52, 'Website', 11, 600, C.muted), i('ArrowUpRight', 337, 37, 17, C.muted),
  g('Introduction illustration', 91, 123, 210, 202, [r(0, 0, 210, 202, C.lime, 62), g('Phone card', 61, 21, 92, 155, [r(0, 0, 92, 155, C.green, 19), r(30, 9, 34, 7, C.darkGreen, 5), r(10, 42, 72, 83, C.ivory, 12), c(46, 67, 14, C.lime), i('Phone', 36, 57, 20, C.green), r(23, 94, 46, 5, '#CCD4C4', 2.5), r(20, 109, 52, 5, '#CCD4C4', 2.5), r(34, 141, 24, 3, C.lime, 1.5)], -8), c(169, 155, 27, C.ivory), c(169, 155, 22, C.green), i('Check', 158, 144, 22, C.ivory)]),
  eyebrow(24, 377, 'A LITTLE SETUP. A LITTLE CALM.'), t(24, 431, 'Your person,\none tap away.', 38, 800, C.ink, 45), t(24, 545, 'Choose someone you trust. Monotap keeps\ntheir number close, for the moments you\nneed them.', 13, 400, C.muted, 22),
  g('Default trusted contact', 24, 618, 342, 87, [r(0, 0, 342, 87, C.white, 22, C.border), c(35, 42, 21, C.lime), t(28, 49, 'T', 18, 700, C.green), t(69, 35, 'Trusted contact', 13, 700), t(69, 56, '0967 026 0645', 12, 400, C.muted), t(268, 46, 'Change', 11, 700, C.green)]),
  t(24, 729, 'The default is a personal trusted contact. Check the\nnumber and make sure this person is right for you.', 10, 400, C.muted, 17), button(24, 778, 342, "Looks good, let's start", { icon: 'ArrowRight', fill: C.green }), i('BookUser', 89, 851, 18, C.green), t(119, 865, 'Choose my own contact', 12, 700, C.green), i('ShieldCheck', 57, 900, 16, C.green), t(80, 913, 'No account. Contacts stay on this device.', 10, 400, C.muted), t(59, 942, 'For immediate danger, call local emergency services.', 9, 400, C.muted)
]);

scene('05 / Mobile app / Contacts', 'contacts-mobile', 390, 844, [
  mobileHeader(), eyebrow(24, 118, 'THE PEOPLE YOU COUNT ON'), t(24, 166, 'My contacts.', 35, 800), t(24, 198, 'Choose who is there, when you need them.', 12, 400, C.muted), button(24, 232, 163, 'Add contact', { icon: 'Plus', fill: C.green, height: 46 }),
  g('Primary contact explanation', 24, 303, 342, 60, [r(0, 0, 342, 60, C.lime, 18), i('Star', 17, 19, 21, C.green), t(49, 24, 'Your one-tap contact appears', 11, 500, C.green), t(49, 43, 'on your dashboard.', 11, 500, C.green)]), mobileContact(386, { details: true }),
  t(24, 586, '1 of 20 contacts. Keep at least one trusted contact saved.', 10, 400, C.muted), i('ShieldCheck', 25, 626, 22, C.green), t(57, 641, 'Only the contact you choose is imported.', 11, 600, C.muted), t(57, 662, 'You can also enter any number manually.', 11, 400, C.muted), mobileNav('My contacts', 758)
]);

scene('06 / Mobile app / Contact editor', 'contact-editor-mobile', 390, 844, [
  mobileHeader(), r(0, 0, 390, 844, C.ink, 0, null, .12),
  g('Contact editor / dialog', 12, 121, 366, 689, [r(0, 0, 366, 689, C.ivory, 28), t(24, 49, 'Choose your go-to person', 22, 800), i('X', 319, 27, 20, C.muted), t(24, 80, 'A parent, a friend, or someone you can count on.', 11, 400, C.muted), button(24, 105, 318, 'Choose from phone', { fill: C.lime, color: C.green, icon: 'BookUser', height: 48 }), t(24, 178, 'You can also enter a number below.', 10, 400, C.muted),
    ...[['Name', 'Trusted contact', 212], ['Phone number', '09670260645', 306], ['Relationship (optional)', 'Default contact', 428]].map(([label, value, y]) => g(`Input / ${label}`, 24, y, 318, 79, [t(0, 0, label, 11, 700), r(0, 14, 318, 50, C.white, 14, C.border), t(16, 46, value, 13, 400)])), t(24, 398, 'Include a country code for international numbers.', 10, 400, C.muted), r(25, 526, 20, 20, C.green, 6), i('Check', 27, 528, 16, C.ivory), t(56, 541, 'Make this my one-tap contact', 11, 600), button(24, 576, 318, 'Save contact', { fill: C.green, icon: 'ArrowRight' }), i('ShieldCheck', 40, 648, 16, C.green), t(64, 661, 'Stored on this device when you save.', 10, 400, C.muted)])
]);

scene('07 / Mobile app / Settings', 'settings-mobile', 390, 1270, [
  mobileHeader(), eyebrow(24, 117, 'SIMPLE. PERSONAL. YOURS.'), t(24, 165, 'A little control.', 34, 800), t(24, 199, 'Your app, your contacts, your device.', 12, 400, C.muted),
  g('Settings / Your privacy', 24, 239, 342, 330, [r(0, 0, 342, 330, C.white, 22, C.border), i('ShieldCheck', 22, 24, 26, C.green), t(62, 45, 'Your privacy', 20, 800), t(22, 88, "Monotap saves contact names and phone\nnumbers in this app's storage on this device.\nIt doesn't upload your contacts or require\nan account.", 12, 400, C.muted, 21), t(22, 187, "Contacts aren't synced by Monotap. Device or\nbrowser backups may include local app data.\nClearing browser data or uninstalling may\nremove contacts. Anyone with access to this\ndevice can open the app; use your device\nlock for privacy.", 12, 400, C.muted, 21)]),
  g('Settings / Keep it close', 24, 586, 342, 196, [r(0, 0, 342, 196, C.white, 22, C.border), i('Smartphone', 22, 22, 25, C.green), t(62, 43, 'Keep it close', 20, 800), t(22, 82, 'Add Monotap to your home screen. After the\nfirst load, the app can open offline. Calls still\nneed a phone connection.', 12, 400, C.muted, 21), button(22, 139, 176, 'Install options', { fill: C.lime, color: C.green, height: 40 })]),
  g('Settings / About calling', 24, 799, 342, 190, [r(0, 0, 342, 190, C.white, 22, C.border), i('LockKeyhole', 22, 23, 24, C.green), t(62, 43, 'About calling', 20, 800), t(22, 82, "The call button opens your phone's dialer. You\nconfirm the call. A computer needs a compatible\ncalling app. Your trusted contact is a personal\ncontact, separate from official emergency\nservices.", 12, 400, C.muted, 21)]),
  g('Settings / Reset device', 24, 1006, 342, 159, [r(0, 0, 342, 159, C.white, 22, C.border), i('Trash2', 22, 22, 24, C.red), t(62, 42, 'Reset this device', 20, 800), t(22, 76, 'Remove your saved contacts and start again\nwith the default number, 0967 026 0645.', 11, 400, C.muted, 19), button(22, 111, 177, 'Reset Monotap', { fill: C.ivory, color: C.red, icon: null, height: 36, border: '#E6D5CF' })]), mobileNav('Settings', 1184)
]);

scene('08 / Website / Mobile', 'landing-mobile', 390, 2640, [
  brand(24, 30, .8), button(236, 27, 130, 'Get the app', { height: 40 }), t(24, 192, 'A little tap.', 45, 800, C.ink, 52), t(24, 249, 'A lot of peace\nof mind.', 45, 800, C.green, 52), t(24, 381, 'Your trusted person, one tap away. A simple\nemergency contact app that stays on your device.', 12, 400, C.muted, 21), button(24, 438, 189, 'Open Monotap', { height: 49 }), t(240, 469, 'How it works', 11, 700), i('LockKeyhole', 24, 511, 16, C.green), t(49, 524, 'No account. No tracking. Just your people.', 10, 400, C.muted),
  r(24, 593, 342, 607, C.lime, 74), phoneMock(47, 580, -2),
  g('Mobile promises', 24, 1255, 342, 153, [r(0, 0, 342, 1, C.border), ...[['Phone', 'One tap to your trusted contact.'], ['LockKeyhole', 'No sign-up. Ever.'], ['ShieldCheck', 'Everyday peace of mind.']].flatMap(([icon, text], index) => [i(icon, 3, 21 + index * 43, 20, C.green), t(37, 36 + index * 43, text, 12, 600)]), r(0, 152, 342, 1, C.border)]),
  eyebrow(24, 1473, 'A SMALL SETUP. A BIG COMFORT.'), t(24, 1524, 'Simple from\nthe start.', 36, 800, C.ink, 43),
  ...[['01', 'Choose your person.', 'A parent, a friend, someone you trust. Pick\nfrom your phone or enter a number.', 'UsersRound'], ['02', 'Make it yours.', 'Set your one-tap contact. Your details stay\non this device, ready when you are.', 'Pencil'], ['03', 'Tap when you need them.', 'Open your dialer in a tap. You stay in\ncontrol and confirm the call.', 'Phone']].map(([num, title, body, icon], index) => g(`Mobile step ${num}`, 24, 1609 + index * 175, 342, 160, [r(0, 0, 342, 160, index === 1 ? C.lime : '#ECEFE6', 23), t(20, 29, num, 10, 700, C.green), i(icon, 290, 18, 24, C.green), t(20, 77, title, 19, 800), t(20, 110, body, 11, 400, C.muted, 19)])),
  g('Mobile privacy', 24, 2166, 342, 214, [r(0, 0, 342, 214, C.lime, 27), i('ShieldCheck', 22, 23, 24, C.green), t(22, 91, 'Your people. Your device.', 24, 800), t(22, 128, 'No account. No contact uploads.', 11, 600, C.green), t(22, 164, "Monotap doesn't sync contacts. Device or\nbrowser backups may include app data.", 11, 400, C.muted, 20)]), button(24, 2412, 342, 'Get Monotap'), t(72, 2494, 'Web app · Android · iPhone web app', 11, 400, C.muted), r(24, 2532, 342, 1, C.border), note(24, 2553, 342, 'Monotap calls a trusted contact. For immediate danger,\ncall your local emergency services.'), t(24, 2621, 'A little tap. A lot of peace of mind.', 10, 400, C.muted)
]);

let clipIndex = 0;
function svgNode(node) {
  const opacity = node.opacity === undefined ? '' : ` opacity="${node.opacity}"`;
  if (node.kind === 'rect') return `<rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="${node.radius}" fill="${node.fill || 'none'}"${node.stroke ? ` stroke="${node.stroke}"` : ''}${opacity}/>`;
  if (node.kind === 'circle') return `<ellipse cx="${node.x + node.width / 2}" cy="${node.y + node.height / 2}" rx="${node.width / 2}" ry="${node.height / 2}" fill="${node.fill || 'none'}"${node.stroke ? ` stroke="${node.stroke}"` : ''}${opacity}/>`;
  if (node.kind === 'text') return `<text x="${node.x}" y="${node.y}" font-family="Manrope" font-size="${node.size}" font-weight="${node.weight}" fill="${node.fill}" letter-spacing="${node.spacing}">${node.text.split('\n').map((line, index) => `<tspan x="${node.x}" dy="${index === 0 ? 0 : node.lineHeight}">${esc(line)}</tspan>`).join('')}</text>`;
  if (node.kind === 'icon') return `<g id="Icon-${node.name}" transform="translate(${node.x} ${node.y})">${node.svg}</g>`;
  if (node.kind === 'group') {
    const clipId = node.clipRadius === null ? null : `panel-clip-${clipIndex++}`;
    const content = node.children.map(svgNode).join('\n');
    const clippedContent = clipId ? `<defs><clipPath id="${clipId}"><rect width="${node.width}" height="${node.height}" rx="${node.clipRadius}"/></clipPath></defs><g clip-path="url(#${clipId})">${content}</g>` : content;
    return `<g id="${esc(node.name.replaceAll(' / ', '-').replaceAll(' ', '-'))}" transform="translate(${node.x} ${node.y}) rotate(${node.rotation})">${clippedContent}</g>`;
  }
  throw new Error(`Unknown node ${node.kind}`);
}
for (const board of scenes) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${board.width}" height="${board.height}" viewBox="0 0 ${board.width} ${board.height}" role="img" aria-labelledby="title"><title id="title">${esc(board.name)} — Monotap</title><defs><style>@font-face{font-family:Manrope;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:200 800;font-style:normal}text{font-family:Manrope,Arial,sans-serif}</style></defs><rect width="${board.width}" height="${board.height}" fill="${C.ivory}"/>${board.children.map(svgNode).join('\n')}</svg>`;
  await fs.writeFile(path.join(out, `${board.filename}.svg`), svg);
}
await fs.writeFile(path.join(out, 'artboard-scenes.json'), JSON.stringify({ version: 1, colors: C, artboards: scenes }, null, 2));
await fs.mkdir(path.join(out, 'figma-import'), { recursive: true });
await fs.writeFile(path.join(out, 'figma-import/manifest.json'), JSON.stringify({ name: 'Monotap · Editable GUI import', id: 'monotap-local-gui-import', api: '1.0.0', main: 'code.js', editorType: ['figma'], documentAccess: 'dynamic-page', networkAccess: { allowedDomains: ['none'] } }, null, 2));
const plugin = `// Generated by ../build-artboards.mjs. Runs locally; no network or MCP quota required.
const ARTBOARDS = ${JSON.stringify(scenes)};
const color = hex => ({ r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255 });
const paint = hex => hex ? [{ type: 'SOLID', color: color(hex) }] : [];
const styles = { 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold' };
async function run() {
  for (const style of Object.values(styles)) await figma.loadFontAsync({ family: 'Manrope', style });
  const page = figma.createPage(); page.name = 'Monotap · Editable GUI'; await figma.setCurrentPageAsync(page);
  function add(spec, parent) {
    let node;
    if (spec.kind === 'group') {
      node = figma.createFrame(); node.name = spec.name; parent.appendChild(node); node.resize(spec.width, spec.height); node.fills = []; node.clipsContent = spec.clipRadius !== null; if (spec.clipRadius !== null) node.cornerRadius = spec.clipRadius;
      const angle = spec.rotation * Math.PI / 180; node.relativeTransform = [[Math.cos(angle), -Math.sin(angle), spec.x], [Math.sin(angle), Math.cos(angle), spec.y]];
      for (const child of spec.children) add(child, node);
      return node;
    }
    if (spec.kind === 'text') {
      node = figma.createText(); parent.appendChild(node); node.name = spec.text.replaceAll('\\n', ' '); node.fontName = { family: 'Manrope', style: styles[spec.weight] }; node.fontSize = spec.size; node.lineHeight = { unit: 'PIXELS', value: spec.lineHeight }; node.letterSpacing = { unit: 'PIXELS', value: spec.spacing }; node.textAutoResize = 'WIDTH_AND_HEIGHT'; node.characters = spec.text; node.fills = paint(spec.fill); node.x = spec.x; node.y = spec.y - spec.size * .94; return node;
    }
    if (spec.kind === 'icon') {
      node = figma.createNodeFromSvg(spec.svg); parent.appendChild(node); node.name = 'Icon / ' + spec.name; node.resize(spec.size, spec.size); node.x = spec.x; node.y = spec.y; return node;
    }
    node = spec.kind === 'circle' ? figma.createEllipse() : figma.createRectangle(); parent.appendChild(node); node.name = spec.kind === 'circle' ? 'Decorative circle' : 'Surface'; node.resize(spec.width, spec.height); node.x = spec.x; node.y = spec.y; node.fills = paint(spec.fill); node.strokes = paint(spec.stroke); if (spec.kind === 'rect') node.cornerRadius = spec.radius; node.opacity = spec.opacity === undefined ? 1 : spec.opacity; return node;
  }
  let left = 0; const imported = [];
  for (const board of ARTBOARDS) {
    const frame = figma.createFrame(); page.appendChild(frame); frame.name = board.name; frame.resize(board.width, board.height); frame.x = left; frame.y = 0; frame.fills = paint('#F5F5F0'); frame.clipsContent = true;
    for (const spec of board.children) add(spec, frame);
    imported.push(frame); left += board.width + 140;
  }
  figma.currentPage.selection = imported; figma.viewport.scrollAndZoomIntoView(imported); figma.closePlugin('Imported 8 Monotap artboards with editable text and vector controls.');
}
run().catch(error => { figma.closePlugin('Import stopped: ' + error.message); });
`;
await fs.writeFile(path.join(out, 'figma-import/code.js'), plugin);
await fs.writeFile(path.join(out, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Monotap — GUI handoff</title><style>@font-face{font-family:Manrope;src:url(data:font/woff2;base64,${font});font-weight:200 800}*{box-sizing:border-box}body{margin:0;background:#eff1e8;color:#202722;font-family:Manrope,Arial,sans-serif}header{padding:48px;max-width:1200px;margin:auto}h1{font-size:40px;margin:0 0 16px}p{line-height:1.7;color:#687268}a{color:#427b54;font-weight:700}.boards{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:32px;padding:0 48px 60px;max-width:1600px;margin:auto}article{padding:20px;background:#f5f5f0;border:1px solid #dee3d8;border-radius:22px}h2{font-size:16px}img{width:100%;height:440px;object-fit:contain;object-position:top;border-radius:8px}.links{display:flex;gap:16px;flex-wrap:wrap;font-size:12px}@media(max-width:600px){header{padding:28px}h1{font-size:30px}.boards{padding:0 20px 40px}}</style><header><h1>monotap. GUI handoff</h1><p>Eight screens in Manrope, ivory, and leaf green. SVG files preserve text elements and named groups. The local Figma import plugin creates native editable layers.</p><a href="https://www.figma.com/design/iaqcvsAGCEpLadQ1vPpMIN">Open saved Figma concept and foundations ↗</a></header><main class="boards">${scenes.map(board => `<article><h2>${esc(board.name)}</h2><a href="${board.filename}.svg"><img alt="${esc(board.name)}" src="${board.filename}.svg"></a><p class="links"><a href="${board.filename}.svg" download>SVG artboard</a><a href="${board.filename}.png" download>PNG preview</a></p></article>`).join('')}</main></html>`);
console.log(`Generated ${scenes.length} SVG screens and a local editable Figma import plugin.`);
