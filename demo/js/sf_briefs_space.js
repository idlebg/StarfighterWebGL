// sf_briefs_space.js — our own briefing texts and tips of the eleven missions in space (T/8, E/2, E/12, M/2, M/5, M/6, M/11, M/12,
// H/8, H/10, H/12), added to SF.MISSION_BRIEFS of sf_briefs.js (block E). Written from what each mission file does and checked by
// flying them (tests/pilot.js); nothing of the original's texts is used. Data only: no DOM, no simulation.
// A tip may name a key as {action}: SF.briefHtml puts in the key of today. A pair [a, b] is one tip in two wordings: a with MORE ORDERS TO
// WINGMEN (CLASSIC and MODERN), b without (ORIGINAL 1995, where our own four orders do nothing): SF.briefTips picks.
(function (root) {
  'use strict';
  Object.assign(root.SF.MISSION_BRIEFS, {
    'T/8': {
      text: 'Out of the air for the first time. An old station plays the enemy today. Eight satellites stand guard around it, and now and then it throws out a fighter.\n' +
        'Take the satellites first, then the station itself. Two wingmen fly with you. Nothing pulls you down up here, and nothing stops you except the rocks. When the station is gone, the mothership waits for you.',
      tips: ['There is no ground here, so there is no height: the display says how far your target is above or below you.', 'The rocks lie in one layer below you. Stay above it when you are in a hurry.',
        'Every hit on the station counts, wherever it lands. Fly past it, turn, and come again.'],
    },
    'E/2': {
      text: 'Three of our labs are under attack. They study how the enemy hides his ships, and somebody over there does not like it: ten fighters are on their way to the hulls.\n' +
        'Fly in with five wingmen and destroy all ten. The labs shoot back with everything they have, and it will be over in half a minute, one way or the other. Lose one lab and the mission is lost.',
      tips: ['A fighter that you hit lets go of the lab and turns on you. Hit as many of them as you can.', 'Look at what is behind a fighter before you fire: your lasers hurt the labs too.', 'The labs hang side by side, ahead of you and higher up.'],
    },
    'E/12': {
      text: 'The attack on the labs came from here: two stations, four satellites, and thirty-one guns and missile sites on platforms of their own. Whatever we send into this sector is shot at from this place.\n' +
        'You start in the mothership with two wingmen. Destroy both stations and the four satellites. The platforms are not on the list, but they do not know that.',
      tips: ['One station stands alone. Take it first. The other one sits in the middle of the platforms, with the satellites.', 'The platforms only fire at what flies low. Twenty cells above the station they are silent.',
        'A station throws out fighters for as long as it lives.'],
    },
    'M/2': {
      text: 'They have strung two hundred and fifty-six heavy guns across the dark like a net, and eight satellites hold it together. Six of our pilots are caught in it: a beam pulls them round and round on a fixed course.\n' +
        'You get a ship that was built for this, faster than anything you have flown. Destroy the eight satellites, and the net opens. All six pilots must live, and so must the mothership. Then come home.',
      tips: ['Twenty-five cells above the satellites nobody shoots at you.', 'This ship is very fast. Let go of the thrust before you turn.', 'The guns aim at you and hit what is in between. That can be a satellite, or one of the six.'],
    },
    'M/5': {
      text: 'The jump went wrong. The scanner is dead, the map is empty, and fifteen fighters know where you are.\n' +
        'The mothership is out there, somewhere far below you, and looks for you as well. Find her and dock. Nothing else counts today.',
      tips: ['Fly west and down, further down than you have ever been.', 'There is no transmitter to destroy here. Look for the lights of the mothership.', 'The fifteen are faster than you and on nobody\'s list. Do not stay to fight them.'],
    },
    'M/6': {
      text: 'One supply station, hardly guarded, said the message. The message was a lie. Eight satellites stand around it, six cruisers and eight fighters fly their rounds in the dark, and there is no mothership behind you.\n' +
        'Four of ours are already in the fight. Destroy the station, the six cruisers and the three fighters that are marked. Then we will have a word with whoever sent that message.',
      tips: ['The satellites are not on the list. They fire all the same.', ['Take a cruiser that is far from the others and send your wingmen with you: {orderMine}.', 'Take the cruiser that is farthest from the others.'], 'No dock, no repair. Stay away from the fight until your shields are full again.'],
    },
    'M/11': {
      text: 'Two cruisers have followed our trail, each with six fighters in its wake, and now they have found the mothership.\n' +
        'You start from her bay with five wingmen. Destroy both cruisers before they are through with her, then come home.',
      tips: ['The twelve fighters are not on the list, but they are quick. Keep moving.', 'They come from the left and from the right. Meet the first one on its way, and stay with it until it is gone.', ['{orderMine} sends all your wingmen against your target.', '{orderAttack} sends your wingmen out to attack.']],
    },
    'M/12': {
      text: 'Everything we have learned out here is in this ship, and today it is tested. The enemy knows it too: twenty-five fighters are coming, and every single one of them is after you.\n' +
        'Seven wingmen fly at your side. No mothership, no dock, no place to hide. Shoot down all twenty-five.',
      tips: ['They all shoot at you, and they hit each other. Fly through the middle of them.', '{orderAttack} sends your wingmen into the fight. Do it in the first seconds.', 'Twenty mega bombs are on board. Without gravity they fly straight ahead.'],
    },
    'H/8': {
      text: 'They are back at the labs, and this time they know exactly what they want: everything we have found out about their cloak. Eighteen fighters, from all sides at once.\n' +
        'You have five wingmen and three labs that shoot back. All three must stand when it is over, and it is over quickly.',
      tips: ['Look after the lab that is hurt most: the line at the top says how each of them stands.', ['{orderMine} sends all your wingmen against the fighter you have marked. Do it in the first seconds.', '{orderAttack} sends your wingmen into the fight. Do it in the first seconds.'],
        'Keep clear of the labs. A crash costs them more than a laser does.'],
    },
    'H/10': {
      text: 'We know the way: this is the place of the false message, and now we know what it is. Three stations, six cruisers, nine satellites and three marked pilots: the heart of their fleet in space, twenty-one targets.\n' +
        'Four of ours go in with you. No mothership, no way back. If this falls, they have no harbour left out here.',
      tips: ['Begin with the stations. They throw out fighters for as long as they live.', 'This time the satellites count. They hang a little below the stations.', ['Take your time, and send your wingmen with you against every station and cruiser: {orderMine}.', 'Take your time. Fall back when your shields are low, and come again.']],
    },
    'H/12': {
      text: 'Four motherships in one sector for the first time: our whole fleet has come together to end this. And they are already here. Six cruisers that nobody can see, three hunters as invisible as they are, and twelve more that do not care who sees them.\n' +
        'Seven wingmen fly with you. Destroy all twenty-one. Not one of the four motherships may be lost. Then come home, for good.',
      tips: ['Your scanner finds the cloaked ships, your eyes and your missiles do not. Use the laser and aim by the red marks.', 'The cruisers first: they hurt the motherships most, and they throw out fighters for as long as they live.', 'Any of the four takes you in when it is done. Fly to the nearest.'],
    },
  });
})(window);
