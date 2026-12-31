// sf_briefs.js — the missions the menu offers and our own briefing texts for them (phase 2, T-036; split off sf_frontend.js
// for the battle run, so that missions and menu never share a file). The original's briefing texts are not used (rights,
// T-021): the texts below are our own, written from what each mission file does. At the end the tips of the loading screen
// (SF.loadTip). Data only: no DOM, no simulation.
(function (root) {
  'use strict';
  const SF = root.SF;
  // the missions that are crafted and tested in mission mode (tools/export_missions.py has the same list)
  const READY = ['T/1', 'T/2', 'T/3', 'T/4', 'T/5', 'T/6', 'T/7', 'T/8', 'T/9', 'T/10', 'T/11', 'T/12', 'T/13', 'T/14', 'T/15',
    'E/1', 'E/2', 'E/3', 'E/4', 'E/5', 'E/6', 'E/7', 'E/8', 'E/9', 'E/10', 'E/11', 'E/12', 'E/13', 'E/14', 'E/15',
    'M/1', 'M/2', 'M/3', 'M/4', 'M/5', 'M/6', 'M/7', 'M/8', 'M/9', 'M/10', 'M/11', 'M/12', 'M/13', 'M/14', 'M/15',
    'H/1', 'H/2', 'H/3', 'H/4', 'H/5', 'H/6', 'H/7', 'H/8', 'H/9', 'H/10', 'H/11', 'H/12', 'H/13', 'H/14', 'H/15'];
  SF.MISSIONS_READY = READY;
  // these maps have no hangar, whatever capacity the mission file gives (tests/missions_play_test.js compares)
  const NO_HANGAR = { DEATH1_E_12E_12: 1, DEATH1_E_31BLNK: 1, DEATH1_H_04BLNK: 1, BASIC_M_12M_12: 1, DEATH1_BLNKBLNK: 1,
    BLANK_BLNKBLNK: 1, BLANK_M_04BLNK: 1, BLANK_H_09BLNK: 1, SPACE_BLANK: 1 };      // (the last four: space)
  // the maps of space with guns and missile sites on platforms; the others have none, whatever the mission file says about defences
  SF.SPACE_MAPS_WITH_GUNS = { BLANK_M_04BLNK: 1, BLANK_H_09BLNK: 1 };
  SF.MAPS_WITHOUT_HANGARS = NO_HANGAR;
  // cruisers without a launch point in their record (demo/data/graphics_*.js, shipData): they launch nothing, whatever the mission file says
  SF.CRUISERS_WITHOUT_BAY = { CHEMICAL32: 1, PLASTIC34: 1, DEATH34: 1, EARTH232: 1 };
  // our own briefing texts (not the original's)
  const BRIEFS = {
    'T/1': {
      text: 'A quiet first flight over the Academy. Nobody shoots at you. Turn, climb, dive, fly fast and slow until the ship feels ' +
        'like yours.\n' +
        'Then go home: the blue mark shows where the mothership is. Fly to her, come round behind her and into the lit bay between her ' +
        'engines. In MODERN frames of light lead you in, and at the end she draws you into the bay.',
      tips: ['{map} opens the map. The mothership is the blue mark on it.', 'Green marks are friends: two fighters fly with her, and three carriers drive round the base. Do not shoot them.', 'Four buildings of the base hide a bonus. Shoot them and see.',
        'Never shoot at the mothership. Keep it up and she is no longer your friend.'],
    },
    'T/2': {
      text: 'Your first targets: three buildings, close together on the east side of the Academy.\n' +
        'Fly to the red marks and destroy all three. A few guns on the ground shoot back, but nobody hunts you in the air. When the third ' +
        'building is down, the mission is done.',
      tips: ['Red marks show the targets, on the screen and on the map: {map}.', 'Guns on the ground shoot only while you are below 40 cells. Climb higher to rest.',
        'Come in low and slow, shoot, pull up and turn round for the next pass.', 'Two more buildings hide a bonus.'],
    },
    'T/3': {
      text: 'A longer flight, and the first strangers in the air. Eleven targets stand along the west side of the land, from the far ' +
        'south to the north.\n' +
        'Four enemy fighters fly over the same ground. They keep to their way and never shoot, whatever you do: good moving targets to ' +
        'practise on. When the last target is down, fly home and dock with the mothership.',
      tips: ['To hit a fighter with the laser, aim a little ahead of it.', 'A missile needs a target: {cycleTarget} goes from one to the next. Crystals bring missiles.',
        'A big tree in the south-east hides the switch of the guns: shoot it and they sleep for eight seconds.', 'The land has no end. Fly on to the east and you come back from the west.'],
    },
    'T/10': {
      text: 'The deck of Darkworld, east side. Twenty rockets stand ready there in four groups, with fourteen gun and ' +
        'missile towers around them. All of it has to go.\n' +
        'Four fighters are in the air already, and it is the mothership they want, not you. They count as targets, and she ' +
        'must survive: thin them out before you work through the rockets.',
      tips: ['The four groups stand in one line from south to north: one long pass sees all of them.', 'Rockets do not set each other off. Every one needs its own hit.'],
    },
    'T/12': {
      text: 'Dry rock country with listening posts dug into it. Three radars and three guns stand due north of you; behind them, ' +
        'further north-east, two hangars and three more radars.\n' +
        'Nobody is in the air when you arrive. The hangars change that as soon as you come near, so take them early or be ' +
        'quick about it.',
      tips: ['The three nearer radars also feed the base guns: each one you destroy puts every gun to sleep for six seconds.',
        'A closed hangar cannot launch. Hit the hangars first and the sky stays empty.'],
    },
    'T/13': {
      text: 'An enemy squadron is out on exercise, twenty-two fighters strong, most of them busy hunting each other. That is ' +
        'your cover: slip in underneath and take their radar line and both hangars.\n' +
        'The fighters are not on your list. Fight them if you must, but the way home is the mothership, not a victory over ' +
        'all of them.',
      tips: ['The radars are wired to each other, and the fire runs along the wire. It starts at the one rock tower in the line: hit that and watch.',
        'Leave the exercise alone. A fighter you shoot at forgets about the others.'],
    },
    'T/15': {
      text: 'Two transmission masts out on the water keep this sector talking to its fleet. One stands in the far north, the ' +
        'other in the south, both between gun platforms.\n' +
        'The moment one mast falls the other one calls for help, and it needs 38 seconds to get through. Bring down both ' +
        'inside that time. Four fighters patrol between them and turn on you when you come close; two more are after the mothership.',
      tips: ['The world wraps round: from the northern mast fly on north, and the southern one comes up in a few seconds.',
        'Line up before you shoot. The clock starts with the first mast, not with you.'],
    },
    'E/1': {
      text: 'Your scanner is dead: a transmitter in the south-east jams it, and with it every mark on your maps. Find the ' +
        'control tower that carries it and tear it down.\n' +
        'Ten fighters know where you are even if you do not know where they are. All ten have to go as well. There is no ' +
        'mothership in this sector, so nobody comes to fetch you.',
      tips: ['The tower stands in field 6A of the map. In the air no mark shows it to you: fly there and look for it.', 'Shoot the tower first: with the scanner back the fighters show up on it.'],
    },
    'E/3': {
      text: 'A chemical works spread over five valleys. Tanks, plants and rockets stand in tight groups of seven, each group ' +
        'close to its own guns and missile sites: 36 targets altogether.\n' +
        'The sky is empty at first. Four hangars will see to that once they hear you.',
      tips: ['Seven to a group: count them before you turn away.', 'One group stands in the west, one in the south-west, one in the north-west and two in the east.'],
    },
    'E/6': {
      text: 'Someone has given our codes away, and the transmitters that spread them stand on Darkworld: four in the ' +
        'middle, eight in a ring around them.\n' +
        'Four fighters are waiting, and most of them are waiting for you. Twelve towers, four fighters, then home.',
      tips: ['Take the ring in one turn and the middle on the way out.', 'The towers are tall. A missile from a distance is safer than a low pass between them.'],
    },
    'E/7': {
      text: 'The enemy keeps a camp in the western desert where prisoners learn to change sides. The houses, the towers and ' +
        'the two palaces are to be levelled, thirteen buildings in all.\n' +
        'Nine fighters cover it. They start out after you, but some of them will turn on the mothership, and she cannot ' +
        'shake them off alone for long.',
      tips: ['One of the targets stands alone in the far north-east.', 'WARNING ! MOTHERSHIP UNDER ATTACK is meant for you.',
        'Some of the buildings here hold a surprise. Not all of them are targets.'],
    },
    'E/8': {
      text: 'A harbour on the northern coast: five carriers, two submarines, and the towers and guns that watch over them. ' +
        'Eighteen targets, most of them on or beside the water.\n' +
        'You fly without a mothership here. The mission is over when the last target is down.',
      tips: ['Ships do not turn away from missiles, but the shore batteries shoot back.', 'Skim the water on the way in and climb only to fire.', 'The hangars launch when you are near. One of them is on the list.'],
    },
    'E/9': {
      text: 'Offices, that is all it looks like. In fact the pilots who hunt you are trained here: seventeen buildings, ' +
        'half of them in one block in the north-east.\n' +
        'The harbour next door is full of missile boats, and seven hangars stand ready.',
      tips: ['One big tree hides a hundred multi-missiles. It stands a little south-west of the office block.', 'Three more places hold a surprise.'],
    },
    'E/10': {
      text: 'This plant tests what it makes by dropping it. A heavy fighter flies the test route with bombs on board and two ' +
        'escorts behind it: that one has to come down.\n' +
        'The twelve buildings of the plant have to go too, six of them to the south, six in the north-east. Three more fighters are ' +
        'over the area, and the ground is thick with guns.',
      tips: ['The bomber never leaves its route, not even under fire. Its escorts do, as soon as it is hit.', 'More than sixty guns stand here. Do not circle: come, shoot, leave.'],
    },
    'E/11': {
      text: 'A fuel depot in the island belt: two oil rigs, two refineries, six submarines waiting to be filled up, and what ' +
        'belongs to them. Sixteen targets, all within reach of each other.\n' +
        'One hangar guards it. Quick work keeps it that way.',
      tips: ['The hangar is on the list. Hit it first and nothing takes off.', 'The rigs and the refineries lie in the south, close to the start. The submarines are further out.'],
    },
    'M/4': {
      text: 'A valley full of gun nests, and between them eleven houses that are more than houses. One of them is the head ' +
        'the locals carved out of the rock.\n' +
        'No fighters are based here. The guns do not need them.',
      tips: ['Twenty-one light guns and ten missile sites: stay below the edge of the valley.', 'ECM helps against the missile sites. The light guns do not care.'],
    },
    'M/7': {
      text: 'A new fighter is flying its trials over the ice, with armour that is on trial as well. It keeps to its test route ' +
        'until somebody shoots at it.\n' +
        'Shoot it down, then destroy the tower and the hangar it came from. Nothing else on this field matters.',
      tips: ['It takes more than twenty missiles to bring it down. Pick up crystals first: lasers, multi-missiles, a wing pod.', 'Your radar shows it before you can see it: a red arrow, pointing where it is heading.'],
    },
    'M/14': {
      text: 'The Academy has been overrun. You know every building: you learned to fly over them. Thirty-eight are in enemy ' +
        'use now and have to be taken away again.\n' +
        'Six of their best machines hold the air. Half of them go for the mothership, so do not leave her alone.',
      tips: ['A big tree in the east hides a hundred mega bombs. Another one in the far north, a hundred and fifty multi-missiles.', 'The best fighters take a lot. Missiles first, then the guns.'],
    },
    'H/1': {
      text: 'Five carriers and four missile boats lie close together, due south of the mothership. This is the fleet that has been looking for you.\n' +
        'Four fighters fly cover low over the water. Sink everything that floats and shoot down everything that flies.',
      tips: ['The fighters start low. Come in high and you have the first shot.', 'The missile boats fire as long as they float. Take them before the carriers.'],
    },
    'H/4': {
      text: 'Five fighters fly in line over Darkworld, each on the tail of the one before. Follow them and they lead ' +
        'you round everything you have to destroy: forty-four domes, towers and guns.\n' +
        'All five have to come down as well. Start from the back and the front may take a while to notice.',
      tips: ['Hit one and the one behind it comes after you. The last one has nobody behind it.', 'The targets stand in a ring around one group in the middle.'],
    },
    'H/5': {
      text: 'Eight hangars on this green coast, between the red roofs, feed the whole front. Close them all. Two wingmen fly with you.\n' +
        'Ten fighters patrol between them and leave their routes when you come close. What comes out of the hangars is after ' +
        'you from the start. ' +
        'The mission ends when the last hangar is down.',
      tips: ['Three of the radars here put the base guns to sleep for eighteen seconds each.', 'Every hangar can send up three. The first one you pass is the first one to shut.'],
    },
    'H/9': {
      text: 'Seven oil rigs, spread as far apart as the sea allows. None of them is hard to sink. Getting to all of them is.\n' +
        'Eight fighters are already closing in on the mothership and every one of them has to go down. Protect her first: ' +
        'without her there is no way home, and no mission.',
      tips: ['Missiles for the fighters, bombs or beam for the rigs.', 'The tactical map shows the fighters and the mothership together.'],
    },
    'H/13': {
      text: 'Four prototypes, armoured like nothing you have met: it takes some fifty missiles to bring one down. They were ' +
        'built on the ice below you, in three hangars behind a ring of missile sites.\n' +
        'Destroy the tower, the hangars, the missile sites and all four machines. There is no mothership here and no second visit.',
      tips: ['They keep to their route until they are hit. Wake them one at a time.', 'Fill the crystal rack first: multi-missiles, a better laser and wing pods decide this one.', 'Every hangar can send up six more.'],
    },
    // ---- the missions with wingmen, cruisers, satellites and vehicles (battle run, 2026-12-22)
    'T/4': {
      text: 'Six tanks are loose on the plastic plain, and the domes, pipes and towers they guard have to go with them. Three pairs of ' +
        'buildings stand in one line south of you, one after the other from east to west. The six towers form a row north of the middle pair.\n' +
        'You start in the bay. Each tank drives its own round, so look for the dust and lead your shots. One fighter flies a patrol and minds its own business.',
      tips: ['Tanks shoot at you and at nobody else, wherever you are. Come from behind and they still turn their gun.', 'Missiles for the ground lock on tanks as well.',
        'Six tanks and twelve buildings are on the list. The fighter is not.'],
    },
    'T/5': {
      text: 'Two cruisers cross the range high above the Academy, one behind the other. Both have to come down, and there are 102 seconds for it.\n' +
        'Nothing else is in your way: no fighters, no ground fire. Climb on the way in, stay behind them and keep firing.',
      tips: ['The clock runs from the first second. Thrust all the way.', 'Lasers do most of the work on a hull this size. Keep the missiles for the last third of its shields.',
        'They come from the south-west. Over the western edge it may be shorter: the world wraps round.'],
    },
    'T/6': {
      text: 'The exam. Eight satellites hang high over the north-west, and six light guns stand in two short rows south of the Academy. All of them must go.\n' +
        'Three motherships are out today, and losing even one of them means you have failed. Three of our fighters fly the round with you, three enemy fighters fly theirs. ' +
        'Thirteen minutes are enough if you do not wander.',
      tips: ['A satellite does not move, but it shoots at you. Come from below or straight at it, never circle in front of it.', 'Satellites hang at 70 cells. Start the climb early.', 'Any of the three motherships takes you in at the end.'],
    },
    'T/7': {
      text: 'Your first flight with company. Three wingmen hold formation with you from the start: they fire when you fire and go after whoever hits you.\n' +
        'Two cruisers with three fighters each come up from the west, high above the range. All eight have to go down. Then take everybody home.',
      tips: [['{orderMine} sends your wingmen against the target you have marked, {orderMe} calls them back to protect you.', '{orderAttack} sends your wingmen into the fight, {orderRegroup} calls them back.'], 'Take the escorts first. The cruisers will still be there, and they launch more fighters if you let them.',
        'Mind your own wingmen: they are in front of your guns more often than you think.'],
    },
    'T/9': {
      text: 'An office quarter that belongs to their secret service: twelve buildings in the north and two missile sites beside them.\n' +
        'Four satellites hang low around the quarter and shoot at everything that comes near. Four fighters fly over it in formation. All of it is on the list.',
      tips: ['Break the satellites first. They stand almost on the ground and have you in sight all the way in.', 'Hit the leader of the four fighters and the other three stop flying in line.', 'Seventeen more missile sites stand on this map. ECM is worth its place here.'],
    },
    'T/11': {
      text: 'A load of gas is on its way to the front. The convoy cruiser is well armoured and not your business: what you are after are the four buildings that load it, two ' +
        'control towers and two hangars in the west.\n' +
        'Launch at once. The guns around the mothership shoot at you even while you sit in her bay, and she takes every hit.',
      tips: ['Fly west over the edge or straight there: the four buildings stand close together.', 'Two of the four are the only hangars here. When they are gone, nothing takes off any more.', 'The cruiser fires back hard. Leave it alone.'],
    },
    'T/14': {
      text: 'A planet of ice that nobody told us about, with a base on it that has been there for years. Twenty-seven buildings and guns stand north-east of you.\n' +
        'Six cruisers fly over the ice in one long line, and each of them carries fighters. All six and the whole base are on the list. This is a long day.',
      tips: ['The cruisers are thin-skinned: a good pass is enough for one of them.', 'Work along their line from one end. Two at once is one too many.', 'The mothership is safe up there. Dock with her when the list is empty, not before.'],
    },
    'E/4': {
      text: 'Their gas works are to be flattened: cooling towers, factories and tanks in five groups north of you, twenty-four buildings in all. Two wingmen fly with you.\n' +
        'Two cruisers are on their way to the mothership at low height. Launch at once and turn on them first: in her bay you do not last ten seconds.',
      tips: ['The cruisers come from the east, one a little higher than the other.', 'Two factories stand alone in the west. They hold beam laser charges for you.', 'More than eighty guns stand on this map. Stay above 40 cells between two groups.'],
    },
    'E/5': {
      text: 'Their whole chain of command is in the air at the same time: four cruisers, two on their way and two that turn on the spot, and eight satellites that carry the ' +
        'orders. Take them out and nobody here knows what to do next.\n' +
        'Twelve of our fighters are up in four groups. Those who lose their leader or their target will come to you.',
      tips: ['The satellites hang low over the south-east, a short flight over the western edge from your start.', 'The two cruisers that turn on the spot have guns all round. Attack from far below.', 'Nothing on the ground is on the list.'],
    },
    'E/13': {
      text: 'A mining station in the ice, far from everything: domes, a hangar, an office and the masts that lead the freighters in. Fourteen targets, all north-east of you.\n' +
        'Three cruisers patrol east of the station. Their armour is the best you have seen so far, and they are not on the list. Be gone before they mind.',
      tips: ['Do not fight the cruisers. It takes minutes, and they launch fighters all the while.', 'Seven of the fourteen targets are thin masts. One hit each, but you have to hit.', 'Keep the hills between you and the patrol.'],
    },
    'E/14': {
      text: 'An arms deal in the islands. The cruiser with the buyers on board is coming in to land, with eight fighters around it, and it must not get there: you have a little over ' +
        'two minutes.\n' +
        'Four more cruisers wait in the north and turn on the spot. They are far too strong for you and not on the list.',
      tips: ['Fly past the escorts, straight at the cruiser. Only the cruiser counts.', 'Its route is short and its height is low. Look for it north-west of your start.', 'As soon as it is down, go home: the hangars here do not stop.'],
    },
    'E/15': {
      text: 'Two rookies took fighters without asking and flew straight into enemy country. Six enemy fighters have found them already.\n' +
        'Shoot down all six and bring both rookies home alive. They are good pilots with no idea of danger, and they start far away from you: full thrust, now.',
      tips: ['There is luck in this one. If a rookie falls in the first seconds, start again.', 'Four of the six are after the first rookie, two after the second. Help the first one first.', 'An enemy you hit forgets the rookie and comes for you. That is what you want.'],
    },
    'M/1': {
      text: 'We test the big bombs today: thirty-one buildings of the old base in the north have to be rubble in five minutes. Every one of them pays with something from the stores.\n' +
        'The base is defended for real, by a hundred and fifty guns and missile sites, and fourteen satellites watch from above. They are not on the list. Launch at once.',
      tips: ['Wide turns cost more time than misses. Plan one line through all groups.', 'The first group stands north of the bay, the last ones in the north-east and the south-west.', 'Whatever the buildings give you, use it at once.'],
    },
    'M/3': {
      text: 'Three heavy bombers are coming for the Academy. They fly high, they launch fighters without a break, and they start to drop their load as soon as they are over the first roofs.\n' +
        'Twenty-nine buildings count as ours. Lose eleven of them and the day is lost. Bring down all three bombers before that.',
      tips: ['Forget the fighters. Every second on a bomber saves a building.', 'They come from the north-west. Meet them over open ground.', 'Launch at once, the mothership is a target as well.'],
    },
    'M/8': {
      text: 'Seven launch sites in two groups on the deck of Darkworld, each one a hangar with a tower behind it. A satellite hangs over every pair and does not let anyone come close.\n' +
        'Fourteen buildings and seven satellites. The hangars are ready to launch when you arrive.',
      tips: ['The mothership waits right between the two groups: three pairs in the west, four in the east.', 'One pass, one pair: satellite, hangar, tower.', 'A hangar that has fallen launches nothing.'],
    },
    'M/9': {
      text: 'Two enemy cruisers have taken the mothership between them, high over the dark side of Darkworld. Eight fighters fly around them. She has a quarter of a minute, perhaps less.\n' +
        'Destroy both cruisers and all eight fighters, and keep her alive.',
      tips: ['Come here with a strong ship. With the lasers you started with this cannot be won.', 'The two cruisers together stand about as much as she does. Take the weaker one of the moment, not both.', 'ECM draws the missiles off her as well as off you.'],
    },
    'M/10': {
      text: 'Three cruisers are on their way to a meeting, one behind the other, high over the islands. None of them may land. Two fighters fly beside each of them.\n' +
        'Five wingmen are with you. While you are there, take the harbour offices and the hangar as well: six buildings in two places.',
      tips: ['The first cruiser is down after three and a half minutes, the others ten seconds apart. Do the buildings afterwards.', 'They come from the east along one straight line.', 'Let your wingmen keep up: at full speed they do not shoot.'],
    },
    'M/13': {
      text: 'An ambush. Two cruisers sit right beside the mothership when you wake up, two more are on their way with fighters around them. She will not hold out for half a minute alone.\n' +
        'Destroy all four cruisers. The fighters are not on the list, and there are many of them.',
      tips: ['Out of the bay, turn, and fire everything you have at the nearest cruiser. There is no time for a plan.', 'Three listening posts feed the ground defences. Each one you destroy puts them to sleep.', 'A rock site in the south-west hides multi-missiles, a lone tree in the north-west mines.'],
    },
    'M/15': {
      text: 'Two trainees fly their first bombing run, and they do it by the book: they follow their route, drop their load and look at nothing else. Five enemy fighters have noticed.\n' +
        'Both trainees must come through. The five fighters have to go, and so do thirty-six targets on the ground. The long row of masts in the middle is quickly done.',
      tips: ['Fighters first. The trainees do not fight back and last about half a minute.', 'One trainee starts in the north, one right beside you.', 'The bombs help you: what the trainees destroy counts.'],
    },
    'H/2': {
      text: 'The enemy\'s bank leaves by cruiser, and it leaves from right beside us. In under a minute it is safe on the ground. Until then it shoots at the mothership with all it has.\n' +
        'Destroy it first. Then the rest: nine fighters on patrol, eleven satellites and thirty-nine buildings in the south-east. Three wingmen are with you.',
      tips: ['Launch, turn and fire: the cruiser is thirteen cells away from the bay.', 'When it is down the hurry is over. Go home for a moment if you need to.', 'Half of the ground targets are guns. Take them from above 40 cells, where they do not shoot.'],
    },
    'H/3': {
      text: 'Twenty-eight satellites filled with nerve gas hang over the Academy, spread over the whole map. They open in less than five minutes, all at once.\n' +
        'That makes ten seconds for each. Three of our fighters help, as long as they last. There is no mothership and no second try.',
      tips: ['Plan a route: a long line north, over the edge, and back again beside it.', 'They hang between 45 and 60 cells. Do not dive between two of them.', 'A lock and two or three missiles is quicker than a turn.'],
    },
    'H/6': {
      text: 'Two rings of transmission masts out on the water, one in the north, one in the south, and between them the voice of the whole enemy fleet. Twenty-six masts and missile sites, eight ' +
        'satellites and eight fighters on patrol are on the list.\n' +
        'Six more fighters have only one thing in mind: the mothership. And the masts are wired. Hit one and a clock starts to run, hit the next one and it stops.',
      tips: ['Never leave with the clock running. An odd mast is a bad mast.', 'Help the mothership before you touch the first mast.', 'Every mast has two missile sites beside it. ECM on.'],
    },
    'H/7': {
      text: 'Everything they own on this coast: harbours, oil rigs, factories, offices and four hangars, thirty-nine targets from one end of the map to the other. Two cruisers hang high ' +
        'over the middle and turn on the spot, six satellites stand around them.\n' +
        'Four wingmen are with you, and you will need them. The mothership waits in the west.',
      tips: ['Start high: satellites and cruisers hang at the same height, and nothing on the ground reaches you there.', 'The two cruisers launch fighters as long as they live.', 'All four hangars are on the list. Begin the ground work with them.'],
    },
    'H/11': {
      text: 'Their largest depot, buried in the ice. Fifty-five buildings and guns, eleven satellites low above them and three cruisers that come and go with supplies. All of it is on the list.\n' +
        'Nobody is waiting for you with a watch in his hand. Do it group by group, and come home in one piece.',
      tips: ['The mothership is safe where she flies. Dock when your shields are low, as often as you like.', 'Clear the satellites of a group before its buildings.', 'The big group in the north-east is a base you may know already.'],
    },
    'H/14': {
      text: 'The fleet. Eight cruisers hang over the islands in two rows, six satellites between them, ten fighters around them, and on the ground a town full of missile sites. We send seven ' +
        'fighters and you.\n' +
        'There is no mothership and no way back. When the last cruiser, satellite, fighter and target is gone, the war in this sector is over.',
      tips: ['Our seven will not last long. Use the first half minute.', 'Four control towers stand in a square in the north-east. Each one you destroy puts the ground defences to sleep.', 'The cruisers do not move. Attack from below, one row after the other.'],
    },
    'H/15': {
      text: 'The mothership is on her way to a meeting on the dark side, and it is a trap: a cruiser on her left, a cruiser on her right, both with the heaviest armour in the enemy fleet.\n' +
        'She needs two minutes to reach her landing place and stands less than one of them. Destroy both cruisers and bring her through.',
      tips: ['Come here with the best ship you can build. Good lasers decide this one.', 'Stay close behind one cruiser until it is gone. Changing targets loses her.', 'Two fighters fly beside the second cruiser. They do not matter.'],
    },
  };
  SF.MISSION_BRIEFS = BRIEFS;
  // what kind of flight a mission is, for its sign in the list (sf_menu_title.js): what decides it, not everything there is to do
  SF.MISSION_KINDS = {
    'T/1': 'flight', 'T/2': 'strike', 'T/3': 'strike', 'T/4': 'strike', 'T/5': 'cruiser', 'T/6': 'mixed', 'T/7': 'dogfight', 'T/8': 'station', 'T/9': 'mixed', 'T/10': 'strike', 'T/11': 'strike', 'T/12': 'strike', 'T/13': 'strike', 'T/14': 'mixed', 'T/15': 'strike',
    'E/1': 'dogfight', 'E/2': 'guard', 'E/3': 'strike', 'E/4': 'strike', 'E/5': 'cruiser', 'E/6': 'strike', 'E/7': 'strike', 'E/8': 'strike', 'E/9': 'strike', 'E/10': 'strike', 'E/11': 'strike', 'E/12': 'station', 'E/13': 'strike', 'E/14': 'race', 'E/15': 'guard',
    'M/1': 'strike', 'M/2': 'guard', 'M/3': 'guard', 'M/4': 'strike', 'M/5': 'flight', 'M/6': 'cruiser', 'M/7': 'strike', 'M/8': 'mixed', 'M/9': 'guard', 'M/10': 'race', 'M/11': 'cruiser', 'M/12': 'dogfight', 'M/13': 'guard', 'M/14': 'strike', 'M/15': 'strike',
    'H/1': 'strike', 'H/2': 'mixed', 'H/3': 'satellite', 'H/4': 'strike', 'H/5': 'strike', 'H/6': 'mixed', 'H/7': 'mixed', 'H/8': 'guard', 'H/9': 'mixed', 'H/10': 'station', 'H/11': 'mixed', 'H/12': 'cruiser', 'H/13': 'dogfight', 'H/14': 'cruiser', 'H/15': 'cruiser',
  };
  // the tips of a mission as they are shown. own: MORE ORDERS TO WINGMEN is on (a pair is one tip in two wordings: sf_briefs_space.js)
  SF.briefTips = (id, own) => ((BRIEFS[id] || {}).tips || []).map((t) => (Array.isArray(t) ? t[own ? 0 : 1] : t));

  // ---- the one line under the bar of the loading screen. It fits the place one flies to: no ground and no digging in space, no mothership where none
  // flies. [when, text]: when all of its words are true (facts below); {action}: the key of today
  const LOAD = [
    ['', 'Fly through crystals. The right ones in a row make your ship stronger: {recipes} shows them.'],
    ['scanner', '{map} opens the map: targets are red, friends are blue and green.'],
    ['keys', 'Every key can be changed: OPTIONS, page CONTROLS.'],
    ['fingers', 'A stick under your thumb, or a finger that slides the aim: OPTIONS, page CONTROLS.'],
    ['', 'Fly on in one direction and you come back on the other side of the map.'],
    ['', 'Your shields come back by themselves. Get out of the fight and give them time.'],
    ['', 'A missile needs a target. {cycleTarget} goes from one to the next.'],
    ['', 'Hold {eyes} and you look at your target while the ship flies on.'],
    ['', 'A fighter behind you? Turn hard. It flies past, and you are behind it.'],
    ['ground', 'Gravity slows a climb and speeds a dive: trade height for speed.'],
    ['ground', 'Lasers dig the ground. Anything standing on a dug cell falls with it.'],
    ['ground', 'Ground guns only fire while you are below 40 cells.'],
    ['mother', 'The mothership\'s bay is open to the rear, between the engine pods.'],
    ['mother', 'In the bay of the mothership your ship is repaired.'],
    ['wing orders', '{orderMine} sends your wingmen against the target you have marked.'],
    ['help', 'When a mission fails twice, the game offers you help. You decide.'],
    ['space', 'The rocks lie in one layer. Above it and below it the way is free.'],
    ['space', 'There is no height in space: the display says how far your target is above or below you.'],
    ['space', 'Nothing pulls you down here. Let go of the thrust and you still slow down; {brake} brakes.'],
    ['space', 'A rock breaks when you shoot at it long enough. Flying round it is quicker.'],
    ['space', 'Without gravity a bomb flies straight on. Point the nose at what it has to hit.'],
    ['space level', 'The ship rights itself in space too. To fly without up and down: OPTIONS, SPACE FLIGHT.'],
    ['space station', 'A station throws out fighters for as long as it lives.'],
    ['space guns', 'The guns on the platforms only fire at what flies low. Stay well above them.'],
  ];
  // m: the mission, or null in free roam; map: its name; set: the picture set of the map ('SPACE': no ground)
  SF.loadTips = function (m, map, set) {
    const kept = m ? m.ships.filter((s) => !SF.missionShipKept || SF.missionShipKept(m, s)) : [], space = m ? String(m.planet).toUpperCase() === 'SPACE' : set === 'SPACE', on = (o, k) => !!(SF[o] && SF[o][k]);
    const is = { ground: !space, space, scanner: !(m && m.scannerBust), mother: !m || kept.some((s) => s.type === 33 && s.side === 1), wing: kept.some((s) => s.type >> 4 === 1 && s.side === 1), orders: on('wingOptions', 'ownOrders'), help: !!m && on('aidOptions', 'failHelp'), level: on('spaceOptions', 'spaceLevel'), fingers: !!(SF.keymap && SF.keymap.fingers), keys: !(SF.keymap && SF.keymap.fingers), station: kept.some((s) => s.type === 34 && s.side === 0), guns: !!SF.SPACE_MAPS_WITH_GUNS[m ? m.map : map] };
    return LOAD.filter((t) => !t[0] || t[0].split(' ').every((k) => is[k])).map((t) => t[1]);
  };
  // one of them, never the same twice in a row; every third time what the briefing says about this mission: TRY AGAIN does not go through the briefing
  // A pilot who has never held the thrust reads how to steer
  const THUMBS = 'Left thumb: steer  \u00b7  FIRE: shoot  \u00b7  lever: speed  \u00b7  the two bars: menu';
  const NEW = '{pitchDown} nose down  \u00b7  {pitchUp} nose up  \u00b7  {rollLeft} {rollRight} turn  \u00b7  {thrust} faster  \u00b7  {fire} shoots  \u00b7  the mouse steers too';
  let last = '';
  SF.loadTip = function (m, map, set) {
    const h = SF.app && SF.app.hints; const first = SF.keymap && SF.keymap.fingers ? THUMBS : NEW; if (h && h.seen && h.seen.thrust !== true && last !== first) return (last = first);
    const own = m ? SF.briefTips(m.id, !!(SF.wingOptions && SF.wingOptions.ownOrders)) : [], all = (own.length && Math.random() < 1 / 3 ? own : SF.loadTips(m, map, set)).filter((t) => t !== last);
    return (last = all[(Math.random() * all.length) | 0] || '');
  };
})(window);
