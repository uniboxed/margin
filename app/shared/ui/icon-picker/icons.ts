// The icons the picker offers (ui/icon-picker/panel.ts): emoji in groups, with the words each is found by, and symbols
// drawn in the text's own colour (the ones every font of a Mac draws at a like size). Every one is a character (ui/icon-text.ts), so every theme draws it. The words are
// Margin's own; an entry is `icon name, other words`. Emoji up to Unicode 15, which every Mac Margin runs on draws.
// An emoji that isn't here is typed or pasted in the search field.

export type Icon = { icon: string, name: string, words: string };
export type IconGroup = { id: string, name: string, icons: readonly Icon[] };

const read = (text: string): Icon[] => text.trim().split(/\s*[|\n]\s*/).filter(Boolean).map((entry) => {
  const at = entry.indexOf(' '), icon = entry.slice(0, at), [name, ...more] = entry.slice(at + 1).split(',');
  return { icon, name: name.trim(), words: `${name} ${more.join(' ')}`.toLowerCase() };
});
/** A symbol that can be an emoji too is asked for as text, in the colour round it. */
const asText = (list: Icon[]): Icon[] => list.map((x) => (/\p{Emoji}/u.test(x.icon) ? { ...x, icon: `${x.icon}\ufe0e` } : x));

const SUGGESTED = `
🏠 Home, house personal | 💼 Work, briefcase job office | 📚 Reading, books study library | 🎓 School, graduation university college class | 💻 Code, laptop computer developer | 🎨 Design, art palette paint | 🧪 Research, science lab test | 💡 Ideas, light bulb
✈️ Travel, plane trip flight | 🎧 Music, headphones listen podcast | 🛒 Shopping, cart buy store | 💰 Money, finance bank budget | ❤️ Favorites, heart love | 🌱 Personal, seedling growth plant | 🏋️ Fitness, gym workout weights | 🍳 Cooking, recipes food kitchen
🎮 Games, play controller | 🎬 Movies, film video | 📷 Photos, camera pictures | 📰 News, newspaper | ✍️ Writing, hand pen notes | 📅 Calendar, date schedule planning | 🚀 Launch, rocket startup project | ⭐ Star, important`;

const SMILEYS = `
😀 Grinning, happy smile | 😃 Smiling, happy joy | 😄 Laughing eyes, happy | 😁 Beaming, grin teeth | 😆 Squinting laugh, haha | 😅 Nervous laugh, sweat phew | 🤣 Rolling on the floor, laugh rofl | 😂 Tears of joy, laugh cry lol
🙂 Slight smile | 🙃 Upside down, silly | 🫠 Melting, hot | 😉 Wink | 😊 Blushing, smile warm | 😇 Halo, angel innocent | 🥰 In love, hearts adore | 😍 Heart eyes, love
🤩 Star struck, wow excited | 😘 Blowing a kiss, love | 😋 Yum, tasty delicious | 😛 Tongue out | 😜 Winking tongue, crazy joke | 🤪 Zany, goofy | 🤑 Money face, rich | 🤗 Hug, hands
🤭 Giggle, oops | 🫣 Peeking, shy | 🤫 Quiet, shush secret | 🤔 Thinking, hmm | 🫡 Salute, yes sir | 🤐 Zipped mouth, secret | 🤨 Raised eyebrow, doubt | 😐 Neutral, meh
😶 No mouth, silent | 😏 Smirk | 😒 Unamused | 🙄 Eye roll | 😬 Grimace, awkward | 😌 Relieved, calm | 😔 Pensive, sad | 😪 Sleepy
🤤 Drooling | 😴 Sleeping, zzz tired | 😷 Mask, sick doctor | 🤒 Fever, ill thermometer | 🤕 Hurt, bandage | 🤢 Nauseous, sick green | 🤧 Sneezing, cold tissue | 🥵 Hot, heat sweating
🥶 Cold, freezing | 😵 Dizzy | 🤯 Mind blown, exploding | 🤠 Cowboy, hat | 🥳 Party, celebrate birthday | 🥸 Disguise, glasses | 😎 Cool, sunglasses | 🤓 Nerd, glasses
🧐 Monocle, inspect | 😕 Confused | 🙁 Frown, sad | 😮 Surprised, wow | 😳 Flushed, embarrassed | 🥺 Pleading, puppy eyes | 😢 Crying, sad tear | 😭 Sobbing, cry loud
😱 Screaming, scared fear | 😖 Confounded | 😤 Huffing, triumph steam | 😡 Angry, mad red | 🤬 Swearing, curse | 😈 Devil, horns mischief | 💀 Skull, dead | 💩 Poop
🤡 Clown | 👹 Ogre, monster | 👻 Ghost, halloween | 👽 Alien, space | 👾 Alien monster, game | 🤖 Robot, bot AI | 😺 Happy cat | 🙈 See no evil, monkey
💋 Kiss, lips | 💌 Love letter | 💘 Heart arrow, cupid | 💖 Sparkling heart | 💕 Two hearts | 💔 Broken heart | ❤️‍🔥 Heart on fire, passion | 🩷 Pink heart
❤️ Red heart, love | 🧡 Orange heart | 💛 Yellow heart | 💚 Green heart | 🩵 Light blue heart | 💙 Blue heart | 💜 Purple heart | 🤎 Brown heart
🖤 Black heart | 🩶 Gray heart | 🤍 White heart | 💯 Hundred, score perfect | 💥 Boom, collision bang | 💫 Dizzy star | 💦 Sweat drops, water | 💬 Speech bubble, chat message talk
💭 Thought bubble, think | 💤 Zzz, sleep`;

const PEOPLE = `
👋 Wave, hello bye hand | ✋ Raised hand, stop | 🖖 Vulcan, spock | 👌 OK hand | 🤌 Pinched fingers, italian | ✌️ Peace, victory | 🤞 Crossed fingers, luck | 🤟 Love you hand
🤘 Rock on, horns metal | 🤙 Call me, shaka | 👈 Point left | 👉 Point right | 👆 Point up | 👇 Point down | ☝️ Index up, one | 👍 Thumbs up, like yes good
👎 Thumbs down, no dislike | ✊ Fist, power | 👊 Punch, fist bump | 👏 Clap, applause | 🙌 Raised hands, celebrate | 🫶 Heart hands, love | 👐 Open hands | 🤝 Handshake, deal partner meeting
🙏 Thank you, pray please | 💅 Nail polish | 🤳 Selfie | 💪 Muscle, strong arm gym | 🦾 Robot arm | 👂 Ear, listen | 👃 Nose | 🧠 Brain, mind think smart
🫀 Heart organ, health | 🦷 Tooth, dentist | 👀 Eyes, look watch | 👁️ Eye, see | 👅 Tongue | 👄 Mouth | 👶 Baby | 🧒 Child, kid
👦 Boy | 👧 Girl | 🧑 Person | 👨 Man | 👩 Woman | 🧓 Older person | 👴 Grandfather, old man | 👵 Grandmother, old woman
🙋 Hand up, question | 🤷 Shrug, unsure | 🤦 Facepalm | 💁 Help desk, information | 🧑‍⚕️ Doctor, nurse health | 🧑‍🎓 Student, graduate | 🧑‍🏫 Teacher, school | 🧑‍⚖️ Judge, law
🧑‍🌾 Farmer, garden | 🧑‍🍳 Cook, chef | 🧑‍🔧 Mechanic, repair | 🧑‍🏭 Factory worker | 🧑‍💼 Office worker, business | 🧑‍🔬 Scientist, research | 🧑‍💻 Developer, coder programmer | 🧑‍🎤 Singer, artist
🧑‍🎨 Artist, painter | 🧑‍✈️ Pilot | 🧑‍🚀 Astronaut, space | 🧑‍🚒 Firefighter | 👮 Police officer | 🕵️ Detective, spy | 💂 Guard | 🥷 Ninja
👷 Construction worker, builder | 🫅 Royal, crown | 🧕 Headscarf | 🤵 Tuxedo, wedding | 👰 Bride, veil wedding | 🤰 Pregnant | 👼 Angel, baby | 🎅 Santa, christmas
🦸 Superhero | 🦹 Villain | 🧙 Wizard, mage | 🧚 Fairy | 🧛 Vampire | 🧜 Mermaid | 🧝 Elf | 🧟 Zombie
💆 Massage, spa | 💇 Haircut | 🚶 Walking | 🧍 Standing | 🏃 Running, run | 💃 Dancing, dance | 🕺 Man dancing, disco | 👯 Dancers
🧖 Sauna, spa | 🧘 Meditation, yoga | 🛀 Bath | 🛌 In bed, sleep | 👭 Women together, friends | 👬 Men together, friends | 👫 Couple, together | 💏 Kissing
💑 Couple in love | 👪 Family | 👨‍👩‍👧 Family of three | 👨‍👩‍👧‍👦 Family of four, kids | 👩‍👧 Mother and daughter | 👨‍👦 Father and son | 👤 One person, profile user | 👥 Two people, team users
🫂 Hugging, support | 👣 Footprints, steps`;

const NATURE = `
🐶 Dog, puppy pet | 🐕 Dog standing, pet | 🐩 Poodle | 🐺 Wolf | 🦊 Fox | 🦝 Raccoon | 🐱 Cat, kitten pet | 🐈 Cat standing, pet
🐈‍⬛ Black cat | 🦁 Lion | 🐯 Tiger | 🐆 Leopard | 🐴 Horse | 🦄 Unicorn, magic | 🦓 Zebra | 🦌 Deer
🐮 Cow | 🐷 Pig | 🐗 Boar | 🐏 Ram | 🐑 Sheep | 🐐 Goat | 🐪 Camel | 🦙 Llama, alpaca
🦒 Giraffe | 🐘 Elephant | 🦏 Rhino | 🦛 Hippo | 🐭 Mouse | 🐹 Hamster | 🐰 Rabbit, bunny | 🐿️ Squirrel, chipmunk
🦫 Beaver | 🦔 Hedgehog | 🦇 Bat | 🐻 Bear | 🐻‍❄️ Polar bear | 🐨 Koala | 🐼 Panda | 🦥 Sloth, slow
🦦 Otter | 🦨 Skunk | 🦘 Kangaroo | 🐾 Paw prints, pets | 🦃 Turkey | 🐔 Chicken | 🐣 Hatching chick | 🐥 Chick
🐦 Bird | 🐧 Penguin, linux | 🕊️ Dove, peace | 🦅 Eagle | 🦆 Duck | 🦢 Swan | 🦉 Owl, night | 🦩 Flamingo
🦚 Peacock | 🦜 Parrot | 🐸 Frog | 🐊 Crocodile | 🐢 Turtle, slow | 🦎 Lizard | 🐍 Snake, python | 🐲 Dragon face
🐉 Dragon | 🦕 Dinosaur, sauropod | 🦖 T-Rex, dinosaur | 🐳 Whale, spouting docker | 🐋 Blue whale | 🐬 Dolphin | 🦭 Seal | 🐟 Fish
🐠 Tropical fish | 🐡 Blowfish | 🦈 Shark | 🐙 Octopus | 🐚 Shell, sea | 🪸 Coral | 🪼 Jellyfish | 🐌 Snail, slow
🦋 Butterfly | 🐛 Bug, caterpillar | 🐜 Ant | 🐝 Bee, honey | 🪲 Beetle | 🐞 Ladybug | 🦗 Cricket | 🕷️ Spider
🕸️ Web, spider | 🦂 Scorpion | 🦠 Microbe, virus | 💐 Bouquet, flowers | 🌸 Cherry blossom, flower spring | 🪷 Lotus | 🌹 Rose, flower | 🥀 Wilted flower
🌺 Hibiscus, flower | 🌻 Sunflower | 🌼 Blossom, daisy | 🌷 Tulip | 🌱 Seedling, plant grow | 🪴 Potted plant, house | 🌲 Evergreen, tree | 🌳 Tree
🌴 Palm tree, beach vacation | 🌵 Cactus, desert | 🌾 Rice plant | 🌿 Herb, green | ☘️ Shamrock | 🍀 Four leaf clover, luck | 🍁 Maple leaf, fall autumn canada | 🍂 Fallen leaves, autumn
🍃 Leaves, wind | 🍄 Mushroom | 🪨 Rock, stone | 🪵 Wood, log | 🌍 Earth, world europe africa | 🌎 Americas, world earth | 🌏 Asia, world earth | 🌑 New moon
🌓 Half moon | 🌕 Full moon | 🌙 Crescent moon, night | 🌛 Moon face | ☀️ Sun, sunny day | 🌞 Sun face | 🪐 Planet, saturn space | ⭐ Star, favorite
🌟 Glowing star | 🌠 Shooting star, wish | 🌌 Milky way, galaxy space | ☁️ Cloud | ⛅ Partly cloudy, weather | 🌧️ Rain, weather | ⛈️ Storm, thunder | 🌨️ Snowing
❄️ Snowflake, winter cold | ⛄ Snowman, winter | 🌬️ Wind | 🌪️ Tornado | 🌈 Rainbow, pride | ☔ Umbrella, rain | ⚡ Lightning, power energy fast electric | 🔥 Fire, hot flame lit
💧 Drop, water | 🌊 Wave, sea ocean water`;

const FOOD = `
🍏 Green apple | 🍎 Red apple, fruit teacher | 🍐 Pear | 🍊 Orange, tangerine | 🍋 Lemon | 🍌 Banana | 🍉 Watermelon | 🍇 Grapes
🍓 Strawberry | 🫐 Blueberries | 🍈 Melon | 🍒 Cherries | 🍑 Peach | 🥭 Mango | 🍍 Pineapple | 🥥 Coconut
🥝 Kiwi | 🍅 Tomato | 🍆 Eggplant | 🥑 Avocado | 🥦 Broccoli | 🥬 Leafy green | 🥒 Cucumber | 🌶️ Chili, hot pepper spicy
🫑 Bell pepper | 🌽 Corn | 🥕 Carrot | 🧄 Garlic | 🧅 Onion | 🥔 Potato | 🍠 Sweet potato | 🥐 Croissant
🥯 Bagel | 🍞 Bread, toast | 🥖 Baguette | 🥨 Pretzel | 🧀 Cheese | 🥚 Egg | 🍳 Fried egg, cooking breakfast | 🧈 Butter
🥞 Pancakes, breakfast | 🧇 Waffle | 🥓 Bacon | 🥩 Steak, meat | 🍗 Chicken leg | 🍖 Meat on bone | 🌭 Hot dog | 🍔 Burger, hamburger
🍟 Fries | 🍕 Pizza | 🥪 Sandwich | 🥙 Pita | 🧆 Falafel | 🌮 Taco | 🌯 Burrito | 🥗 Salad, healthy
🥘 Paella | 🍝 Pasta, spaghetti | 🍜 Noodles, ramen | 🍲 Stew, soup pot | 🍛 Curry, rice | 🍣 Sushi | 🍱 Bento | 🥟 Dumpling
🍤 Shrimp | 🍙 Rice ball | 🍚 Rice | 🍥 Fish cake | 🥠 Fortune cookie | 🍢 Oden | 🍡 Dango | 🍧 Shaved ice
🍨 Ice cream | 🍦 Soft ice cream | 🥧 Pie | 🧁 Cupcake | 🍰 Cake slice, dessert | 🎂 Birthday cake | 🍮 Pudding, flan | 🍭 Lollipop, candy
🍬 Candy, sweet | 🍫 Chocolate | 🍿 Popcorn, movies | 🍩 Donut | 🍪 Cookie | 🌰 Chestnut | 🥜 Peanuts, nuts | 🍯 Honey
🥛 Milk | ☕ Coffee, tea hot drink cafe | 🫖 Teapot | 🍵 Green tea | 🧃 Juice box | 🥤 Soda, cup straw | 🧋 Bubble tea, boba | 🍶 Sake
🍺 Beer | 🍻 Cheers, beers | 🥂 Toast, champagne glasses | 🍷 Wine | 🥃 Whiskey | 🍸 Cocktail, martini | 🍹 Tropical drink | 🍾 Champagne, bottle celebrate
🧊 Ice | 🥄 Spoon | 🍴 Fork and knife, restaurant | 🍽️ Plate, dinner restaurant | 🥢 Chopsticks | 🧂 Salt`;

const ACTIVITY = `
⚽ Soccer, football sport | 🏀 Basketball | 🏈 American football | ⚾ Baseball | 🥎 Softball | 🎾 Tennis | 🏐 Volleyball | 🏉 Rugby
🥏 Frisbee | 🎱 Pool, billiards | 🏓 Ping pong, table tennis | 🏸 Badminton | 🏒 Ice hockey | 🏏 Cricket | 🥅 Goal | ⛳ Golf
🏹 Archery, bow | 🎣 Fishing | 🤿 Diving, snorkel | 🥊 Boxing | 🥋 Martial arts, karate | 🛹 Skateboard | 🛼 Roller skate | 🛷 Sled
⛸️ Ice skate | 🎿 Ski | 🏂 Snowboard | 🪂 Parachute | 🏋️ Weight lifting, gym fitness | 🤸 Gymnastics, cartwheel | 🏌️ Golfer | 🏇 Horse racing
🏄 Surfing | 🏊 Swimming, pool | 🚣 Rowing, boat | 🧗 Climbing | 🚴 Cycling, bike | 🚵 Mountain biking | 🏆 Trophy, winner award | 🥇 Gold medal, first
🥈 Silver medal | 🥉 Bronze medal | 🏅 Medal | 🎖️ Military medal | 🎫 Ticket, event | 🎟️ Admission tickets | 🎪 Circus | 🤹 Juggling
🎭 Theater, drama masks | 🎨 Art, palette paint design | 🎬 Film, movie clapper | 🎤 Microphone, sing karaoke | 🎧 Headphones, music | 🎼 Score, sheet music | 🎹 Piano, keyboard | 🥁 Drum
🎷 Saxophone, jazz | 🎺 Trumpet | 🎸 Guitar, rock | 🪕 Banjo | 🎻 Violin | 🎲 Dice, game random | ♟️ Chess, pawn strategy | 🎯 Bullseye, goal target focus
🎳 Bowling | 🎮 Video game, controller | 🕹️ Joystick, arcade | 🎰 Slot machine, casino | 🧩 Puzzle, piece extension | 🪁 Kite | 🧸 Teddy bear, toy | 🪄 Magic wand
🎉 Party popper, celebrate | 🎊 Confetti | 🎈 Balloon, birthday | 🎁 Gift, present | 🎀 Ribbon, bow | 🎃 Pumpkin, halloween | 🎄 Christmas tree | 🎆 Fireworks
✨ Sparkles, new magic AI | 🧵 Thread, sewing | 🧶 Yarn, knitting | 🪡 Needle`;

const TRAVEL = `
🚗 Car, drive | 🚕 Taxi, cab | 🚙 SUV, car | 🚌 Bus | 🏎️ Race car, fast | 🚓 Police car | 🚑 Ambulance | 🚒 Fire engine
🚐 Van | 🛻 Pickup truck | 🚚 Delivery truck, shipping | 🚛 Truck, lorry | 🚜 Tractor, farm | 🛴 Scooter | 🚲 Bicycle, bike | 🛵 Moped
🏍️ Motorcycle | 🛞 Wheel, tire | 🚨 Alarm light, emergency | 🚥 Traffic light | 🚧 Construction, work in progress | ⛽ Gas station, fuel | 🛑 Stop sign | 🗺️ Map, world trip
🧭 Compass, explore direction | 📍 Pin, place location | 🚂 Train, locomotive | 🚄 High speed train | 🚇 Subway, metro | 🚊 Tram | 🚡 Cable car | ✈️ Airplane, flight travel
🛫 Departure, take off | 🛬 Arrival, landing | 🚁 Helicopter | 🚀 Rocket, launch space startup | 🛸 UFO, flying saucer | 🛰️ Satellite | ⛵ Sailboat, sailing | 🚤 Speedboat
🛳️ Cruise ship | ⛴️ Ferry | 🚢 Ship, ship it | ⚓ Anchor, harbor | 🧳 Suitcase, luggage packing | 🎡 Ferris wheel | 🎢 Roller coaster | 🎠 Carousel
🏗️ Crane, building | 🏠 House, home | 🏡 House with garden, home | 🏘️ Houses, neighborhood | 🏚️ Old house | 🛖 Hut | 🏢 Office building, work company | 🏬 Department store, mall
🏣 Post office | 🏥 Hospital, health | 🏦 Bank, money | 🏨 Hotel | 🏪 Convenience store, shop | 🏫 School | 🏭 Factory, industry | 🏛️ Museum, government history
⛪ Church | 🕌 Mosque | 🛕 Hindu temple | 🕍 Synagogue | ⛩️ Shrine, japan | 🏰 Castle | 🏯 Japanese castle | 🗼 Tower, tokyo
🗽 Statue of Liberty, new york | 🗿 Moai, stone face | ⛲ Fountain | 🏟️ Stadium | 🎑 Moon viewing | 🏝️ Island, beach vacation | 🏖️ Beach, umbrella vacation | 🏜️ Desert
🌋 Volcano | ⛰️ Mountain | 🏔️ Snowy mountain, alps | 🗻 Mount Fuji | 🏕️ Camping, camp | ⛺ Tent, camping | 🏞️ National park | 🛤️ Railway track
🛣️ Highway, road | 🌅 Sunrise, morning | 🌄 Mountain sunrise | 🌇 Sunset, evening | 🏙️ City, skyline | 🌃 Night city, stars | 🌉 Bridge at night | 🌁 Foggy`;

const OBJECTS = `
⌚ Watch, time | 📱 Phone, mobile iphone | 💻 Laptop, computer | ⌨️ Keyboard, typing | 🖥️ Desktop computer, screen | 🖨️ Printer | 🖱️ Mouse, computer | 💾 Floppy disk, save
💿 Disc, cd | 📷 Camera, photo | 📸 Camera flash, photo | 🎥 Movie camera, film | 📹 Video camera | 📽️ Projector | 📞 Phone receiver, call | ☎️ Telephone, call
📺 TV, television watch | 📻 Radio | 🎙️ Studio microphone, podcast | ⏱️ Stopwatch, timer | ⏰ Alarm clock, time | 🕰️ Mantel clock | ⌛ Hourglass, wait | 📡 Antenna, signal
🔋 Battery | 🔌 Plug, electric power | 💡 Light bulb, idea | 🔦 Flashlight | 🕯️ Candle | 🧯 Fire extinguisher | 🗑️ Trash, bin delete | 🛢️ Oil drum
💸 Money with wings, spend | 💵 Dollar, cash money | 💶 Euro, money | 💷 Pound, money | 💴 Yen, money | 🪙 Coin, crypto | 💰 Money bag, finance | 💳 Credit card, payment
🧾 Receipt, invoice tax | 💎 Gem, diamond | ⚖️ Scales, law justice balance | 🪜 Ladder | 🧰 Toolbox, tools | 🪛 Screwdriver | 🔧 Wrench, fix settings | 🔨 Hammer, build
⚒️ Hammer and pick | 🛠️ Tools, repair build | ⛏️ Pick, mining | 🪚 Saw | 🔩 Nut and bolt | ⚙️ Gear, settings | 🧱 Brick, wall | ⛓️ Chains
🧲 Magnet | 💣 Bomb | 🔪 Knife, kitchen | 🗡️ Dagger | ⚔️ Swords, battle | 🛡️ Shield, security protect | 🔮 Crystal ball, future | 🧿 Evil eye, amulet
🔭 Telescope, astronomy | 🔬 Microscope, science | 💊 Pill, medicine | 💉 Syringe, vaccine | 🩹 Bandage | 🩺 Stethoscope, doctor health | 🧬 DNA, biology genetics | 🧫 Petri dish, lab
🧪 Test tube, science lab | 🌡️ Thermometer, temperature | 🧹 Broom, clean | 🧺 Basket, laundry | 🧻 Toilet paper | 🧼 Soap, wash | 🧽 Sponge | 🔑 Key, password
🗝️ Old key | 🚪 Door | 🪑 Chair | 🛋️ Couch, sofa living room | 🛏️ Bed, sleep | 🖼️ Framed picture, art | 🪞 Mirror | 🪟 Window
🛍️ Shopping bags, store | 🛒 Shopping cart, groceries | ✉️ Envelope, email mail letter | 📧 Email, mail | 📥 Inbox | 📤 Outbox, send | 📦 Package, box delivery | 🏷️ Label, tag price
📪 Mailbox | 📮 Postbox | 📜 Scroll, history | 📄 Page, document file | 📑 Bookmark tabs | 📊 Bar chart, statistics report data | 📈 Chart up, growth stocks | 📉 Chart down, loss
🗒️ Notepad, notes | 📆 Tear-off calendar, date | 📅 Calendar, date schedule | 📇 Card index, contacts | 🗃️ Card file box, archive | 🗄️ File cabinet, archive | 📋 Clipboard, tasks list | 📁 Folder, files
📂 Open folder, files | 🗂️ Dividers, organize | 🗞️ Rolled newspaper, news | 📰 Newspaper, news | 📓 Notebook, journal | 📔 Decorated notebook, diary | 📒 Ledger | 📕 Red book
📗 Green book | 📘 Blue book | 📙 Orange book | 📚 Books, library study | 📖 Open book, read | 🔖 Bookmark, save | 🔗 Link, chain url | 📎 Paperclip, attach
📐 Triangle ruler, math | 📏 Ruler, measure | 🧮 Abacus, count | 📌 Pushpin, pin | ✂️ Scissors, cut | 🖊️ Pen, write | 🖋️ Fountain pen, write | 🖌️ Paintbrush, art
🖍️ Crayon, draw | 📝 Memo, note write | ✏️ Pencil, edit write | 🔍 Magnifying glass, search find | 🔒 Locked, lock private | 🔓 Unlocked, open | 🔔 Bell, notification | 📣 Megaphone, marketing announce
📢 Loudspeaker, announce | 👓 Glasses, read | 🕶️ Sunglasses | 🥽 Goggles, vr | 🥼 Lab coat | 👔 Tie, shirt work | 👕 T-shirt, clothes | 👖 Jeans, clothes
🧥 Coat | 👗 Dress | 👟 Sneaker, shoe run | 👠 High heel, shoe | 🥾 Hiking boot | 👜 Handbag | 🎒 Backpack, school | 👑 Crown, king queen
🎩 Top hat | 🧢 Cap, hat | 💄 Lipstick, makeup | 💍 Ring, wedding | ☂️ Open umbrella | 🚬 Cigarette`;

const SIGNS = `
✅ Check mark button, done yes | ☑️ Checked box, done todo | ✔️ Check, done yes | ❌ Cross, no wrong | ❎ Cross button | ➕ Plus, add | ➖ Minus | ➗ Divide
❓ Question, help | ❗ Exclamation, important | ‼️ Double exclamation | ⚠️ Warning, caution | ⛔ No entry, stop | 🚫 Prohibited, forbidden | 🔞 Adults only | ☢️ Radioactive
☣️ Biohazard | ♻️ Recycle, green | ⚜️ Fleur-de-lis | 🔱 Trident | 💠 Diamond with a dot | 🌀 Cyclone, spiral | ♾️ Infinity, forever | 💲 Dollar sign, money
💱 Currency exchange | ™️ Trademark | ©️ Copyright | ®️ Registered | 🔴 Red circle | 🟠 Orange circle | 🟡 Yellow circle | 🟢 Green circle
🔵 Blue circle | 🟣 Purple circle | 🟤 Brown circle | ⚫ Black circle | ⚪ White circle | 🟥 Red square | 🟧 Orange square | 🟨 Yellow square
🟩 Green square | 🟦 Blue square | 🟪 Purple square | 🟫 Brown square | ⬛ Black square | ⬜ White square | 🔶 Orange diamond | 🔷 Blue diamond
🔺 Red triangle | 🔻 Red triangle down | 🔘 Radio button | 🆕 New | 🆒 Cool | 🆓 Free | 🆗 OK | 🆙 Up
🆘 SOS, help | 🅰️ Letter A | 🅱️ Letter B | 🅾️ Letter O | 🅿️ Parking | ℹ️ Information, info | 🔤 Letters, abc text | 🔢 Numbers, 123
0️⃣ Zero, number | 1️⃣ One, number | 2️⃣ Two, number | 3️⃣ Three, number | 4️⃣ Four, number | 5️⃣ Five, number | 6️⃣ Six, number | 7️⃣ Seven, number
8️⃣ Eight, number | 9️⃣ Nine, number | 🔟 Ten, number | #️⃣ Hash, number | *️⃣ Asterisk, star | ▶️ Play | ⏸️ Pause | ⏹️ Stop
⏺️ Record | 🔀 Shuffle | 🔁 Repeat, loop | 🔄 Refresh, sync | 🔎 Search right, find | 🔊 Loud, volume sound | 🔇 Muted, silent | 🎵 Note, music
🎶 Notes, music | 📶 Signal bars, wifi | ♈ Aries, zodiac | ♉ Taurus, zodiac | ♊ Gemini, zodiac | ♋ Cancer, zodiac | ♌ Leo, zodiac | ♍ Virgo, zodiac
♎ Libra, zodiac | ♏ Scorpio, zodiac | ♐ Sagittarius, zodiac | ♑ Capricorn, zodiac | ♒ Aquarius, zodiac | ♓ Pisces, zodiac | ☮️ Peace symbol | ✝️ Cross, christian
☪️ Star and crescent, islam | 🕉️ Om, hindu | ☸️ Wheel of dharma, buddhist | ✡️ Star of David, jewish | ☯️ Yin yang, balance | 🏧 ATM, cash | 🚻 Restroom, toilet | ♿ Wheelchair, accessible
🏁 Finish flag, race | 🚩 Red flag | 🏴 Black flag | 🏳️ White flag | 🏳️‍🌈 Rainbow flag, pride | 🏳️‍⚧️ Transgender flag, pride | 🏴‍☠️ Pirate flag`;

const SYMBOLS = `
★ Star, favorite | ☆ Star outline | ✦ Sparkle, four points | ✧ Sparkle outline | ✱ Asterisk | ✳ Eight spokes, asterisk | ✿ Flower | ❀ Flower outline
♥ Heart, love | ♡ Heart outline | ♦ Diamond, card | ♣ Club, card | ♠ Spade, card | ● Circle, dot | ○ Circle outline | ◉ Fisheye, target
◎ Rings, target | ◐ Half circle | ◆ Diamond shape | ◇ Diamond outline | ■ Square | □ Square outline | ▲ Triangle, up | △ Triangle outline
▶ Triangle right, play | ▼ Triangle down | ⬢ Hexagon | ⬡ Hexagon outline | ⬟ Pentagon | ✚ Cross, health | ☀ Sun, day light | ☾ Moon, night
☂ Umbrella, rain | ❄ Snowflake, winter | ⚡ Bolt, power energy | ♪ Note, music | ♫ Notes, music | ✎ Pencil, write edit | ✉ Envelope, mail email
☎ Telephone, call | ✂ Scissors, cut | ✈ Airplane, travel | ⚓ Anchor | ⚑ Flag, important | ⚐ Flag outline | ⚙ Gear, settings | ⚒ Hammers, tools build
⚖ Scales, law | ⚗ Flask, science lab | ⚛ Atom, science react | ♜ Rook, chess castle | ♞ Knight, chess horse | ♛ Queen, chess crown | ☕ Cup, coffee | ♨ Hot springs, steam
☯ Yin yang, balance | ☮ Peace | ∞ Infinity | ✓ Check, done | ✕ Cross, close | ⌘ Command, mac key | ⌂ Home, house | ⌥ Option, mac key
→ Arrow right | ↻ Turn, refresh | # Hash, number channel | @ At, email | & And, ampersand | % Percent | § Section, law
¶ Paragraph, text | λ Lambda, code | π Pi, math | Σ Sigma, sum math | √ Root, math | Ω Omega | $ Dollar, money | € Euro, money
£ Pound, money | ¥ Yen, money | ₹ Rupee, money | ₿ Bitcoin, crypto`;

/** The flags, by their region codes: each flag is the code in its own letters, its name the system's. */
const REGIONS = 'AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BA BW BR IO VG BN BG BF BI KH CM CA IC CV BQ KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET EU FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI XK KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF KP MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS KR SS ES LK BL SH KN LC PM VC SD SR SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM VI UY UZ VU VA VE VN WF EH YE ZM ZW';
function flags(): Icon[] {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const out = REGIONS.split(' ').map((code) => {
    const name = names.of(code) ?? code;
    return { icon: String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))), name, words: `${name} ${code} flag country`.toLowerCase() };
  });
  // (The three the United Kingdom's parts have, spelled in tag letters.)
  for (const [code, name] of [['gbeng', 'England'], ['gbsct', 'Scotland'], ['gbwls', 'Wales']]) {
    out.push({ icon: `🏴${String.fromCodePoint(...[...code].map((c) => 0xe0000 + c.charCodeAt(0)), 0xe007f)}`, name, words: `${name} flag country`.toLowerCase() });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

let made: IconGroup[] | null = null;
/** Every group, in the order they're shown; read once, as the picker first opens. */
export function iconGroups(): readonly IconGroup[] {
  return made ??= [
    { id: 'suggested', name: 'Suggested', icons: read(SUGGESTED) },
    { id: 'symbols', name: 'Symbols', icons: asText(read(SYMBOLS)) },
    { id: 'smileys', name: 'Smileys and hearts', icons: read(SMILEYS) },
    { id: 'people', name: 'People', icons: read(PEOPLE) },
    { id: 'nature', name: 'Animals and nature', icons: read(NATURE) },
    { id: 'food', name: 'Food and drink', icons: read(FOOD) },
    { id: 'activity', name: 'Activities', icons: read(ACTIVITY) },
    { id: 'travel', name: 'Travel and places', icons: read(TRAVEL) },
    { id: 'objects', name: 'Objects', icons: read(OBJECTS) },
    { id: 'signs', name: 'Signs', icons: read(SIGNS) },
    { id: 'flags', name: 'Flags', icons: flags() },
  ];
}

const plain = (text: string) => text.toLocaleLowerCase('en').normalize('NFD').replace(/\p{M}/gu, '');
/** The icons every word typed is the start of a word of, names first; each once. */
export function findIcons(text: string, groups: readonly IconGroup[] = iconGroups()): Icon[] {
  const typed = plain(text).split(/[\s,]+/).filter(Boolean);
  if (!typed.length) return [];
  const seen = new Map<string, { icon: Icon, rank: number }>();
  for (const icon of groups.flatMap((g) => g.icons)) {
    const words = ` ${plain(icon.words)}`;
    if (!typed.every((w) => words.includes(` ${w}`))) continue;
    const rank = plain(icon.name).startsWith(typed[0]) ? 0 : 1;
    const had = seen.get(icon.icon);
    if (!had) seen.set(icon.icon, { icon, rank }); else had.rank = Math.min(had.rank, rank);
  }
  return [...seen.values()].sort((a, b) => a.rank - b.rank).map((x) => x.icon);
}
