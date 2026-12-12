"""Audit, clean-candidate staging, visual HTML review, and safe merge for SportSnap's 4 weakest classes.

Weakest classes targeted: soccer, field hockey, high jump, boxing.
Other 16 sport classes, backend/models/best_model.keras, backend/models/labels.json,
and preprocessing remain untouched.

Subcommands:
  audit   Scan train/valid/test of the 4 weak classes against held-out splits and
          prediction/CLIP signals; write datasets/_review/weak4_audit.json.
  stage   Download clean Wikimedia Commons candidates into datasets/_moi_tai/<slug>_clean_v1/,
          crop without aspect distortion, filter duplicates/event leakage, and generate
          datasets/_review/duyet_4_lop_yeu.html for mandatory human visual approval.
  merge   Apply an explicitly human-approved JSON plan (approved_by_human=True): move
          flagged files to datasets/_loai_bo/, copy approved candidates into
          datasets/sports-classification/, and update CSVs/class_weights.json.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
import concurrent.futures
import csv
from dataclasses import dataclass, field
import html
import io
import json
from pathlib import Path
import re
import shutil
import sys
import threading
import time
from typing import Any, Callable, Sequence
import urllib.error
import urllib.parse
import urllib.request

import numpy as np
from numpy.typing import NDArray
from PIL import Image, ImageOps

try:
    import cv2
except ImportError:  # backend .venv lacks opencv-python; ORB falls back gracefully to 0
    cv2 = None  # type: ignore[assignment]


PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))


WEAK_CLASSES: tuple[str, ...] = ("soccer", "field hockey", "high jump", "boxing")
NEAR_WEAK_CLASSES: tuple[str, ...] = ("olympic wrestling", "archery", "golf")
ALL_TARGET_CLASSES: tuple[str, ...] = WEAK_CLASSES + NEAR_WEAK_CLASSES
ALL_CLASS_IDS: dict[str, int] = {
    "archery": 0,
    "baseball": 1,
    "basketball": 2,
    "boxing": 3,
    "canoe slamon": 4,
    "field hockey": 5,
    "figure skating women": 6,
    "american football": 7,
    "formula 1 racing": 8,
    "golf": 9,
    "high jump": 10,
    "hockey": 11,
    "olympic wrestling": 12,
    "polo": 13,
    "roller derby": 14,
    "soccer": 15,
    "swimming": 16,
    "tennis": 17,
    "uneven bars": 18,
    "volleyball": 19,
}
ALL_20_CLASSES: tuple[str, ...] = tuple(sorted(ALL_CLASS_IDS, key=lambda name: ALL_CLASS_IDS[name]))
SPORT_SLUGS: dict[str, str] = {
    "soccer": "soccer",
    "field hockey": "field_hockey",
    "high jump": "high_jump",
    "boxing": "boxing",
    "olympic wrestling": "olympic_wrestling",
    "archery": "archery",
    "golf": "golf",
}
DEFAULT_CLASS_IDS: dict[str, int] = {
    "archery": 0,
    "boxing": 3,
    "field hockey": 5,
    "golf": 9,
    "high jump": 10,
    "olympic wrestling": 12,
    "soccer": 15,
}
SPLIT_TARGETS: dict[str, int] = {"train": 300, "valid": 15, "test": 25}
IMAGE_EXTS: frozenset[str] = frozenset({".jpg", ".jpeg", ".png", ".webp"})
USER_AGENT = "SportSnapAcademicDatasetCurator/1.0 (IUH Computer Vision Project; contact: sportsnap-academic)"

CLIP_PROMPTS: dict[str, tuple[str, str]] = {
    "soccer": (
        "sports action photo of soccer players kicking or dribbling a visible soccer ball on grass field",
        "portrait headshot, players walking with backs turned without ball, referee back closeup, crowd stands, empty stadium, american football helmet",
    ),
    "field hockey": (
        "sports action photo of field hockey players holding curved stick hitting ball on turf",
        "player walking holding water bottle without stick, portrait headshot, crowd, ice hockey rink helmet, tennis racket",
    ),
    "high jump": (
        "modern athletics high jump athlete arching over horizontal crossbar onto foam mat",
        "vintage black and white sand pit jump, pole vault with long pole, medal ceremony podium portrait, golf field",
    ),
    "boxing": (
        "two boxers wearing boxing gloves punching sparring inside boxing ring ropes",
        "parade walkout holding country sign placard, medal ceremony podium, referee raising hand portrait, cameraman outside ring, cropped shorts waist",
    ),
    "olympic wrestling": (
        "two olympic freestyle or greco-roman wrestlers in singlets grappling on wrestling mat",
        "pro wrestling entertainment ring ropes, portrait headshot, medal ceremony podium, crowd stands, empty mat",
    ),
    "archery": (
        "athlete archer drawing a recurve or compound bow aiming arrow in archery competition",
        "empty target board closeup without archer, hunting animal in forest, portrait headshot, medal ceremony podium, tv scoreboard",
    ),
    "golf": (
        "golfer swinging a golf club hitting a golf ball on grass tee or fairway",
        "empty golf course landscape scenery without player, golf cart, portrait posing at sponsor banner, car automobile, disc golf",
    ),
}

COMMON_NEG_PROMPTS: tuple[str, ...] = (
    "a closeup portrait or headshot of a person standing upright looking at camera",
    "a person wearing a jacket, hoodie, or backpack walking or waving",
    "a team group photo of players standing in a row or posing together",
    "a medal ceremony, podium, trophy award, or press interview",
    "an empty stadium, empty field, empty gym, or empty boxing ring with nobody fighting",
    "a building exterior, facade, street, or spectators in bleachers",
    "closeup of sports equipment, gloves on wall, ring bell, corner post, or 3D render",
)

ACTION_MULTI_PROMPTS: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "soccer": (
        (
            "sports action photo of soccer players kicking or dribbling a soccer ball during a match on grass",
            "football match action on the pitch with players chasing or kicking the ball",
        ),
        COMMON_NEG_PROMPTS + ("american football or rugby players", "players standing still in a pre-match lineup"),
    ),
    "field hockey": (
        (
            "sports action photo of field hockey players running with curved sticks and ball on turf",
            "field hockey match in play with athletes hitting the ball with hockey sticks",
        ),
        COMMON_NEG_PROMPTS + ("ice hockey players on ice rink", "family photo or athletes posing and hugging"),
    ),
    "high jump": (
        (
            "closeup photo of a high jump athlete mid-air clearing a horizontal bar",
            "athletics high jump jumper arching over crossbar onto landing mat",
        ),
        (
            "portrait headshot of a person standing upright looking at camera",
            "person wearing a jacket hoodie or backpack waving",
            "athlete sprinting upright on a flat running track",
            "two athletes hugging or celebrating together",
            "medal ceremony podium or group lineup photo",
            "pole vault athlete holding a long vertical pole",
            "empty stadium building or empty track",
            "empty high jump landing mattress or crossbar with no athlete jumping",
            "diving into swimming pool or BMX bicycle stunt",
            "postage stamp vintage sepia print or drawing",
        ),
    ),
    "boxing": (
        (
            "two boxers wearing boxing gloves actively fighting and punching inside a boxing ring",
            "action photo of a boxing match bout with two fighters sparring in the ring",
        ),
        COMMON_NEG_PROMPTS
        + (
            "an empty boxing ring inside a gym room with no boxers fighting",
            "wrestling or lucha libre match",
            "trainer putting headgear on a boxer",
            "antique lithograph etching engraving painting sketch or vintage cigarette trading card",
            "distant arena scoreboard view above crowd in dark stadium",
        ),
    ),
    "olympic wrestling": (
        (
            "two olympic amateur wrestlers wearing singlets grappling and tackling on a wrestling mat",
            "freestyle or greco-roman wrestling match action between two athletes on mat",
        ),
        COMMON_NEG_PROMPTS
        + (
            "pro wrestling entertainment show inside ring ropes",
            "sumo wrestlers or arm wrestling",
            "judo or karate athletes in white gi uniform",
            "antique lithograph etching engraving painting sketch or statue",
            "referee raising hand standing portrait",
        ),
    ),
    "archery": (
        (
            "sports photo of an archer drawing a bow and aiming an arrow during an archery tournament",
            "target archery athlete shooting with recurve bow and sight",
        ),
        COMMON_NEG_PROMPTS
        + (
            "closeup of round archery target board with arrows and no person",
            "medieval costume reenactment or bow hunting in woods",
            "antique lithograph etching engraving painting statue or museum bow",
            "tv broadcast scoreboard overlay",
        ),
    ),
    "golf": (
        (
            "sports action photo of a golfer swinging a golf club on a golf course",
            "golf player putting or hitting golf ball out of sand bunker or tee",
        ),
        COMMON_NEG_PROMPTS
        + (
            "empty green golf course landscape trees and pond with no golfer swinging",
            "person driving or standing next to a golf cart",
            "volkswagen golf car or automobile on road",
            "miniature golf or disc golf frisbee basket",
            "antique lithograph etching engraving painting or vintage card",
        ),
    ),
}

SEARCH_QUERIES: dict[str, tuple[str, ...]] = {
    "soccer": (
        '"UEFA" match',
        "Bundesliga Fußballspiel",
        '"FIFA" match players',
        '"Premier League" match',
        '"Championship" soccer match',
    ),
    "field hockey": (
        '"EuroHockey" match',
        '"FIH" hockey',
        '"field hockey" Olympics',
        '"Pan American Games" field hockey',
        "Feldhockey Bundesliga",
    ),
    "high jump": (
        '"World Athletics" high jump',
        '"European Athletics" high jump',
        '"high jump" Olympics crossbar',
        "Hochsprung Meisterschaften",
        '"fosbury flop" athletics',
    ),
    "boxing": (
        '"boxing" Summer Olympics ring',
        '"Youth Olympics" boxing',
        '"Pan American Games" boxing',
        '"amateur boxing" championship ring',
        "Boxkampf Meisterschaft",
    ),
    "olympic wrestling": (
        '"freestyle wrestling" Olympics',
        '"Greco-Roman wrestling" championship',
        '"Youth Olympics" wrestling',
        '"Pan American Games" wrestling',
        "Ringen Meisterschaft",
    ),
    "archery": (
        '"World Archery" competition',
        '"archery" Summer Olympics',
        '"Youth Olympics" archery',
        '"Pan American Games" archery',
        '"recurve" tournament archery',
    ),
    "golf": (
        '"PGA" golf swing',
        '"LPGA" tournament',
        '"European Tour" golf',
        '"Open" golf bunker swing',
        "Golfturnier Abschlag",
    ),
}

# Zero-negation ("no"/"without" forbidden for bag-of-words CLIP!) 4-pillar visual verification prompts.
FOUR_PILLAR_PROMPTS: dict[str, dict[str, tuple[tuple[str, ...], tuple[str, ...]]]] = {
    "soccer": {
        "pose": (
            ("wide or medium action shot of soccer players running kicking or tackling in a match",),
            ("headshot face portrait", "group of people standing still in a line posing", "closeup macro of shoes and ankles on ground"),
        ),
        "equipment": (
            ("round soccer ball on grass pitch with players",),
            ("empty hands walking talking", "holding trophy medal microphone or water bottle", "oval brown american football"),
        ),
        "attire": (
            ("matching team soccer jersey athletic shorts long socks and cleats",),
            ("blue denim jeans street trousers", "military camouflage uniform combat boots", "winter coat suit jacket or hoodie"),
        ),
        "venue": (
            ("green grass football stadium pitch with white field markings or goal net",),
            ("concrete street sidewalk parking lot cars", "patchy dirt yard residential house", "indoor room wall studio backdrop"),
        ),
    },
    "field hockey": {
        "pose": (
            ("athletes running crouched striking ball in field hockey match",),
            ("players standing hugging celebrating in a line", "headshot portrait smiling at camera", "closeup of shoes on ground"),
        ),
        "equipment": (
            ("curved J-shaped field hockey sticks hitting small round ball on turf",),
            ("empty hands walking holding water bottle", "ice hockey puck and goalie skates", "tennis racket"),
        ),
        "attire": (
            ("players wearing matching team field hockey jersey skirt or shorts knee socks and shin guards",),
            ("ice hockey bulky shoulder pads cage helmet", "blue denim jeans street clothes", "winter coat jacket"),
        ),
        "venue": (
            ("bright green or blue artificial turf field hockey pitch with white markings or goal cage",),
            ("white frozen indoor ice hockey rink with boards", "dirt yard with trees", "plain wall or empty grandstand"),
        ),
    },
    "high jump": {
        "pose": (
            ("athlete arched upside down backward over crossbar in Fosbury flop high jump",),
            ("athlete standing upright walking on track", "two people hugging celebrating", "headshot portrait"),
        ),
        "equipment": (
            ("horizontal striped high jump crossbar suspended between upright standards over landing mat",),
            ("person talking with clipboard and microphone", "empty folding table chair", "sand pit takeoff board"),
        ),
        "attire": (
            ("track athlete wearing tight sleeveless singlet shorts and spiked track shoes",),
            ("everyday street jeans t-shirt and hoodie", "winter tracksuit coat", "barefoot swimsuit"),
        ),
        "venue": (
            ("modern athletics track stadium with thick foam high jump landing mattress",),
            ("sand pit dirt clearing in village", "solid wall blocking frame", "empty dark grandstand"),
        ),
    },
    "boxing": {
        "pose": (
            ("two boxers throwing punches fighting in a bout",),
            ("tight headshot portrait of one face", "person sitting on stool", "referee raising hand award"),
        ),
        "equipment": (
            ("fighters wearing red and blue padded boxing gloves",),
            ("bare hands wrestling", "barefoot kickboxing leg kick"),
        ),
        "attire": (
            ("boxers wearing satin boxing shorts athletic singlet and headgear",),
            ("street polo shirt button shirt jeans", "winter jacket suit"),
        ),
        "venue": (
            ("elevated boxing ring with horizontal ropes corner pads and canvas",),
            ("macro face crop filling entire frame", "outdoor patio dining tables white tablecloths", "office ceiling tiles hallway"),
        ),
    },
    "olympic wrestling": {
        "pose": (
            ("two amateur wrestlers grappling throwing or sprawling low in active bout",),
            ("referee raising athlete arm standing upright", "wrestler standing waving alone", "headshot face portrait"),
        ),
        "equipment": (
            ("official circular red-orange and blue padded wrestling competition mat",),
            (
                "roped entertainment ring with turnbuckles",
                "sandy dirt clearing or wooden stage",
                "product catalog on white backdrop",
            ),
        ),
        "attire": (
            ("two wrestlers wearing tight red and blue spandex wrestling singlets and wrestling shoes",),
            (
                "cotton t-shirt board shorts street clothing",
                "Scottish tartan kilt",
                "white cotton judo gi belt uniform",
                "referee wearing black and white striped shirt",
            ),
        ),
        "venue": (
            ("olympic or championship indoor arena with regulation colored circular mat and tournament backdrop",),
            ("outdoor grass field or beach sand", "empty gym mat in far distance", "white studio cutout background", "school classroom brick wall"),
        ),
    },
    "archery": {
        "pose": (
            ("three-quarter body shot of archer standing upright drawing bow and aiming",),
            ("tight macro closeup of face nose lips or fingers", "people walking with backs turned", "sitting in chair or standing idle"),
        ),
        "equipment": (
            ("recurve bow or compound bow with bowstring and arrow",),
            ("person holding clipboard pen or binoculars", "empty hands cheering raising arms"),
        ),
        "attire": (
            ("official tournament archery team jersey polo shirt chest protector and armguard",),
            ("blue denim jeans cargo pants", "traditional ethnic folk robe costume hat", "military camouflage combat uniform", "winter parka hoodie"),
        ),
        "venue": (
            ("outdoor archery tournament shooting range grass field and stadium targets",),
            ("plain white tent canvas wall closeup", "dark blurry wall indoor gym", "dense forest bushes backyard"),
        ),
    },
    "golf": {
        "pose": (
            ("full body shot of golfer swinging golf club or putting stance",),
            ("person bending down touching ground with hand", "person squatting crouching on knees", "headshot portrait smiling at camera"),
        ),
        "equipment": (
            ("golfer swinging metal golf club at white golf ball",),
            ("golf cart vehicle", "empty park trees lake landscape"),
        ),
        "attire": (
            ("golfer wearing collared polo shirt golf trousers or skirt cap and golf glove",),
            ("military camouflage uniform boots", "blue jeans t-shirt streetwear", "skeleton costume"),
        ),
        "venue": (
            ("sunny green golf course fairway putting green or sand bunker",),
            ("solid pitch black dark background", "giant white advertising text banner wall", "concrete city parking lot road"),
        ),
    },
    "american football": {
        "pose": (
            ("american football players throwing passing catching tackling or running in match play",),
            ("headshot portrait smiling at camera", "team group standing posing in a row", "coach speaking at press microphone"),
        ),
        "equipment": (
            ("pointed oval brown leather american football held or thrown between players",),
            ("round white soccer ball on grass", "empty hands standing holding trophy", "baseball bat and glove"),
        ),
        "attire": (
            ("american football helmet with metal facemask shoulder pads numbered jersey and pants",),
            ("soccer shorts jersey knee socks", "street hoodie suit jeans", "rugby shorts bare heads"),
        ),
        "venue": (
            ("green american football gridiron stadium field with yard numbers hash marks or goalposts",),
            ("indoor press room backdrop", "basketball hardwood court", "street parking lot concrete"),
        ),
    },
    "baseball": {
        "pose": (
            ("baseball pitcher throwing batter swinging bat or fielder catching ball in action",),
            ("tight face portrait looking at camera", "players standing lined up for national anthem", "trophy presentation on stage"),
        ),
        "equipment": (
            ("baseball bat swinging or leather baseball glove mitt catching white ball",),
            ("tennis ball yellow court", "empty hands holding paper or microphone", "podium trophy award"),
        ),
        "attire": (
            ("baseball uniform button jersey baseball pants batting helmet or team cap",),
            ("blue denim jeans casual t-shirt", "winter parka suit tie", "cricket white sweater pads"),
        ),
        "venue": (
            ("baseball diamond dirt infield pitcher mound green outfield grass and stadium",),
            ("indoor basketball court", "empty dark wall portrait studio", "concrete sidewalk street"),
        ),
    },
    "basketball": {
        "pose": (
            ("basketball players jumping shooting dunking dribbling or defending in game",),
            ("team group photo posing smiling", "coach sitting on bench in suit", "headshot portrait of player"),
        ),
        "equipment": (
            ("orange basketball and hoop backboard rim on court",),
            ("folded towel bottle on bench", "empty hands clapping waving", "green grass pitch"),
        ),
        "attire": (
            ("sleeveless basketball tank jersey matching athletic shorts and basketball sneakers",),
            ("suit jacket dress shirt street jeans", "long sleeve soccer kit", "casual hoodie pants"),
        ),
        "venue": (
            ("polished wooden indoor basketball hardwood court with painted three-point key and arena stands",),
            ("office hallway conference wall", "grass field outdoors", "empty concrete floor"),
        ),
    },
    "canoe slamon": {
        "pose": (
            ("athlete paddling whitewater slalom kayak or canoe leaning through rapid waves",),
            ("athlete standing on dry shore posing with paddle", "medal podium ceremony", "headshot portrait smiling"),
        ),
        "equipment": (
            ("sleek slalom kayak or canoe hull double-bladed paddle and hanging red-green slalom gates",),
            ("large dragon boat or rowing shell eight", "speedboat motorboat yacht", "empty river landscape trees"),
        ),
        "attire": (
            ("kayaker wearing spray skirt buoyancy vest helmet and race bib number",),
            ("street t-shirt denim jeans jacket", "formal suit dress", "swimsuit lying on beach"),
        ),
        "venue": (
            ("churning foaming whitewater river rapids course with overhead wires and slalom poles",),
            ("calm lake reflection mirror water", "indoor swimming pool lanes", "concrete parking lot"),
        ),
    },
    "figure skating women": {
        "pose": (
            ("female figure skater performing spiral spin jump camel or graceful glide on one blade",),
            ("two male hockey players checking into boards", "skater sitting on bench smiling closeup portrait", "medal ceremony standing on podium"),
        ),
        "equipment": (
            ("white leather figure skates with toe pick blades slicing ice",),
            ("curved ice hockey stick and puck", "speed skating clap skates helmet", "gymnastics uneven bars"),
        ),
        "attire": (
            ("female figure skater wearing sparkling sequined skating dress or leotard skirt",),
            ("bulky padded ice hockey jersey cage helmet", "casual winter jacket jeans", "gymnastics barefoot floor mat"),
        ),
        "venue": (
            ("smooth reflective indoor figure skating ice rink arena with clean ice surface",),
            ("outdoor snowy mountain ski slope", "gymnastics blue floor mat", "empty seating stands"),
        ),
    },
    "formula 1 racing": {
        "pose": (
            ("formula one single-seater race car speeding cornering on asphalt race track",),
            ("drivers waving from vintage convertible road cars in slow parade", "driver headshot portrait standing in garage", "crowd selfie press conference"),
        ),
        "equipment": (
            ("open-wheel open-cockpit formula one car with front wing rear wing halo and slick tires",),
            ("closed-cockpit gt touring car rally hatchback suv or convertible road car", "motorcycle superbikes", "empty trophy cabinet"),
        ),
        "attire": (
            ("racing cockpit with helmeted formula one driver",),
            ("man in polo shirt jeans standing by parked car", "convertible parade street clothes sunglasses", "pit crew selfie"),
        ),
        "venue": (
            ("asphalt formula one grand prix circuit track with red-white painted apex curbs and catch fences",),
            ("city street traffic crosswalk", "grass lawn car show", "indoor showroom carpet"),
        ),
    },
    "hockey": {
        "pose": (
            ("ice hockey players skating shooting puck or goalkeeper making save in action",),
            ("players posing lined up in locker room or bench", "headshot portrait smiling", "referee standing alone"),
        ),
        "equipment": (
            ("ice hockey stick rubber puck and ice skates on rink",),
            ("duffel equipment bags stacked in locker hallway", "green grass field cone", "basketball hoop floor"),
        ),
        "attire": (
            ("ice hockey players wearing helmet cage jersey padded hockey pants and shin guards",),
            ("short skirt field hockey socks", "street hoodie winter coat jeans", "roller derby knee pads"),
        ),
        "venue": (
            ("white frozen ice hockey rink surface with dasher boards glass plexiglass and red-blue ice lines",),
            ("green outdoor field grass", "indoor wooden court", "empty arena concourse"),
        ),
    },
    "polo": {
        "pose": (
            ("mounted polo players galloping leaning to swing mallet in grass match",),
            ("team riders standing posed lined up in a row for group photo", "people holding champagne glasses at garden party", "single horse walking in dirt paddock"),
        ),
        "equipment": (
            ("long bamboo polo mallet held by mounted rider on horseback",),
            ("horse leaping painted jump obstacle pole", "red inflatable ball on beach sand", "empty wooden stable stall"),
        ),
        "attire": (
            ("polo player wearing pith polo helmet collared team jersey white breeches and tall riding boots",),
            ("casual street blue jeans and jacket", "formal evening party cocktail dress suit", "jockey racing silks"),
        ),
        "venue": (
            ("expansive mowed green grass polo field with horse hooves kicking turf",),
            ("sandy ocean beach shore", "indoor dirt riding barn fence", "garden patio tents cocktail reception"),
        ),
    },
    "roller derby": {
        "pose": (
            ("roller derby skaters skating leaning jamming and blocking around flat oval track",),
            ("posed group portrait smiling standing still", "single skater headshot selfie", "people walking in street shoes"),
        ),
        "equipment": (
            ("quad roller skates knee pads wrist guards and skating helmet",),
            ("wooden skateboard on concrete park ramp", "running sneakers on outdoor pavement", "bicycle helmet handlebar"),
        ),
        "attire": (
            ("roller derby jersey number striped knee socks shorts and protective skating helmet pads",),
            ("everyday denim jeans casual sweater", "ice hockey bulky shoulder pads", "formal dress shoes"),
        ),
        "venue": (
            ("indoor flat oval roller derby track marked with tape boundary lines on gymnasium or polished concrete floor",),
            ("outdoor street sidewalk road", "grass field outdoors", "empty dark hallway"),
        ),
    },
    "swimming": {
        "pose": (
            ("competitive swimmer mid-stroke swimming butterfly breaststroke backstroke freestyle or diving into pool water",),
            ("swimmer standing poolside wearing winter parka", "headshot portrait dry face on medal podium", "torso standing upright on block wall only"),
        ),
        "equipment": (
            ("splashing pool water wake around swimmer wearing swim goggles and swim cap",),
            ("beach surfboard or sailboat", "dry land gym weights treadmill", "microphones press table"),
        ),
        "attire": (
            ("competitive racing swimsuit or jammer silicone swim cap and swimming goggles",),
            ("long winter tracksuit jacket pants", "everyday street shirt jeans", "dry towel wrapped around shoulders"),
        ),
        "venue": (
            ("blue indoor or outdoor competition swimming pool with floating lane ropes and water surface",),
            ("sandy ocean beach waves", "solid dark ceiling wall", "concrete hallway"),
        ),
    },
    "tennis": {
        "pose": (
            ("tennis player lunging swinging tennis racket to hit yellow ball in match",),
            ("tight headshot chest portrait walking off court", "man seated resting under umbrella bench", "trophy ceremony holding plate"),
        ),
        "equipment": (
            ("strung oval tennis racket held in hand swinging toward yellow fuzzy ball",),
            ("empty hands jogging warm up", "holding silver trophy cup", "water bottle towel on chair"),
        ),
        "attire": (
            ("athletic tennis polo or tank top tennis skirt or shorts wristband and court shoes",),
            ("everyday winter coat street jeans", "suit jacket dress clothes", "soccer cleats shin guards"),
        ),
        "venue": (
            ("green blue or orange clay hard or grass tennis court with net and painted white court lines",),
            ("solid sponsor wall closeup", "indoor dark corridor", "green grass soccer pitch"),
        ),
    },
    "uneven bars": {
        "pose": (
            ("female gymnast swinging handstand release or giant rotation on uneven parallel wooden bars",),
            ("tight inverted torso crop on dark background", "athlete standing waving on medal podium", "sitting resting on chair"),
        ),
        "equipment": (
            ("two parallel horizontal wooden uneven bars with metal support upright cables",),
            ("stacked blue landing mats in storage", "holding gold medal bouquet", "empty spectator bleachers"),
        ),
        "attire": (
            ("female artistic gymnast wearing sleek competition leotard gymnastics wrist grips and chalked hands",),
            ("male gymnast white long pants ring straps", "street hoodie jeans sneakers", "figure skating dress blades"),
        ),
        "venue": (
            ("indoor artistic gymnastics arena with blue landing mats under uneven bars apparatus",),
            ("solid dark crowd backdrop filling entire frame", "outdoor athletics track", "empty corridor wall"),
        ),
    },
    "volleyball": {
        "pose": (
            ("volleyball players jumping to spike block set or dive dig airborne ball near net",),
            ("players standing walking idly on sand smiling", "tight face portrait near banner", "team group standing on podium"),
        ),
        "equipment": (
            ("spherical colorful volleyball in play near high horizontal net with red-white side antennas",),
            ("empty hands walking near scoreboard pole", "orange leather basketball", "soccer ball on grass"),
        ),
        "attire": (
            ("indoor volleyball team jersey knee pads court shoes or beach volleyball tank top",),
            ("casual street denim shorts hoodie", "thick winter jacket suit", "swimming trunks beach towel"),
        ),
        "venue": (
            ("indoor polished volleyball court or beach volleyball sand court with net",),
            ("empty crowd bleachers", "solid scoreboard banner wall", "grass field"),
        ),
    },
}

COMMON_BLOCKED_WORDS: tuple[str, ...] = (
    "portrait",
    "headshot",
    "podium",
    "medal",
    "prata",
    "ouro",
    "bronze",
    "ceremony",
    "award",
    "trophy",
    "walkout",
    "parade",
    "placard",
    "opening",
    "closing",
    "press",
    "interview",
    "conference",
    "coach",
    "manager",
    "crowd",
    "supporter",
    "spectator",
    "exterior",
    "facade",
    "stadium_outside",
    "logo",
    "diagram",
    "map",
    "poster",
    "stamp",
    "statue",
    "sculpture",
    "painting",
    "drawing",
    "cartoon",
    "illustration",
    "esport",
    "foosball",
    "subbuteo",
    "table_football",
    "futsal",
    "beach_soccer",
    "rugby",
    "american_football",
    "gaelic",
    "australian_rules",
    "floorball",
    "lacrosse",
    "hurling",
    "bandy",
    "pole_vault",
    "long_jump",
    "triple_jump",
    "mma",
    "ufc",
    "kickboxing",
    "muay_thai",
    "wwe",
    "judo",
    "karate",
    "taekwondo",
    "sand_pit",
    "vintage",
    "historic",
    "gruppenfoto",
    "lineup",
    "line-up",
    "pre-match",
    "pre_match",
    "pre-fight",
    "pre_fight",
    "before_the_match",
    "senior_day",
    "poly_haven",
    "panorama",
    "render",
    "met_dp",
    "bm_cc",
    "cigarettes",
    "pugilist",
    "lithograph",
    "etching",
    "engraving",
    "minr",
    "panoramio",
    "blacksaud",
)

SPORT_BLOCKED_WORDS: dict[str, tuple[str, ...]] = {
    "soccer": ("american football", "nfl", "rugby", "futsal", "beach soccer", "table football", "subbuteo"),
    "field hockey": ("ice hockey", "ice_hockey", "nhl", "khl", "puck", "rink", "stanley cup", "floorball"),
    "high jump": (
        "pole vault",
        "pole_vault",
        "long jump",
        "triple jump",
        "sand pit",
        "hurdles",
        "hurdle",
        "wasserspringen",
        "bmx",
        "high_jump_mattress",
        "file:high_jump_mat.",
        "file:high_jump_bar.",
        "wanita_di_indonesia",
        "step.jpg",
    ),
    "boxing": (
        "kickboxing",
        "muay thai",
        "mma",
        "ufc",
        "wrestling",
        "judo",
        "karate",
        "taekwondo",
        "weigh-in",
        "weigh in",
        "lucha libre",
        "lucha_libre",
        "dambe",
        "corner post",
        "ring bell",
        "set-up",
        "headgear",
        "photoshop",
        "gleason",
        "community hub",
        "geograph.org.uk",
        "espn 3d",
        "kids boxing",
    ),
    "olympic wrestling": (
        "wwe",
        "wwf",
        "smackdown",
        "monday night raw",
        "wwe raw",
        "nxt",
        "tna",
        "aew",
        "pro wrestling",
        "professional wrestling",
        "lucha libre",
        "lucha_libre",
        "sumo",
        "arm wrestling",
        "arm_wrestling",
        "mud wrestling",
        "thumb wrestling",
        "judo",
        "jiu-jitsu",
        "bjj",
        "mma",
        "ufc",
        "boxing",
        "ncaa",
        "folkstyle",
        "scholastic",
        "division iii",
        "varsity",
        "usafa",
    ),
    "archery": (
        "hunting",
        "bowhunting",
        "crossbow",
        "kyudo",
        "mounted archery",
        "horseback",
        "cupid",
        "coat of arms",
        "target only",
        "archery target",
        "arrow head",
        "arrowhead",
        "museum",
    ),
    "golf": (
        "mini golf",
        "minigolf",
        "miniature golf",
        "putt-putt",
        "disc golf",
        "frisbee",
        "golf cart",
        "golf_cart",
        "clubhouse",
        "golf course",
        "aerial",
        "volkswagen",
        "vw golf",
        "vw_golf",
        "hatchback",
        "automobile",
        "gulf",
    ),
    "formula 1 racing": ("drivers parade", "parade", "safety car"),
    "polo": ("beach polo", "arena polo", "team photo", "celebrates"),
}

BLOCKED_EXTS: tuple[str, ...] = (".svg", ".gif", ".tif", ".tiff", ".pdf", ".webm", ".ogv")
GENERIC_TITLES: frozenset[str] = frozenset(
    {"soccer", "field hockey", "high jump", "boxing", "olympic wrestling", "wrestling", "archery", "golf", "image", "photo", ""}
)
HISTORIC_YEAR_RE = re.compile(r"(?:^|[\s_\-/.,(])19[2-6][0-9](?=$|[\s_\-/.,)])")


@dataclass
class IsolationRecord:
    """Lightweight image descriptor used for cross-split isolation and overcluster filtering."""

    image: Image.Image | None
    embedding: NDArray[np.float32] | None
    dhash: int
    event_key: str
    author: str
    action_score: float = 0.0
    dhash_mirror: int | None = None
    identifier: str = ""
    meta: dict[str, Any] = field(default_factory=dict)


def compute_dhash(image: Image.Image, hash_size: int = 8) -> int:
    """Compute a 64-bit horizontal gradient difference hash using PIL + NumPy."""
    gray = ImageOps.exif_transpose(image).convert("L").resize(
        (hash_size + 1, hash_size), Image.Resampling.BILINEAR
    )
    arr = np.asarray(gray, dtype=np.int16)
    diff = arr[:, 1:] > arr[:, :-1]
    bits = 0
    for val in diff.flatten():
        bits = (bits << 1) | int(bool(val))
    return bits


def hamming_distance(a: int, b: int) -> int:
    """Count differing bits between two integer perceptual hashes."""
    return (int(a) ^ int(b)).bit_count()


def min_pair_dhash_distance(
    a_dhash: int,
    a_mirror: int | None,
    b_dhash: int,
    b_mirror: int | None,
) -> int:
    """Minimum Hamming distance across original and horizontally mirrored views."""
    dists = [hamming_distance(a_dhash, b_dhash)]
    if a_mirror is not None:
        dists.append(hamming_distance(a_mirror, b_dhash))
    if b_mirror is not None:
        dists.append(hamming_distance(a_dhash, b_mirror))
    if a_mirror is not None and b_mirror is not None:
        dists.append(hamming_distance(a_mirror, b_mirror))
    return min(dists)


def orb_inlier_count(img_a: Image.Image, img_b: Image.Image) -> int:
    """Return RANSAC homography inlier count between two images via OpenCV ORB."""
    if cv2 is None:
        return 0
    arr_a = np.asarray(
        ImageOps.exif_transpose(img_a).convert("L").resize((224, 224), Image.Resampling.BILINEAR)
    )
    arr_b = np.asarray(
        ImageOps.exif_transpose(img_b).convert("L").resize((224, 224), Image.Resampling.BILINEAR)
    )
    orb = cv2.ORB_create(nfeatures=400)
    kp1, des1 = orb.detectAndCompute(arr_a, None)
    kp2, des2 = orb.detectAndCompute(arr_b, None)
    if des1 is None or des2 is None or len(kp1) < 8 or len(kp2) < 8:
        return 0
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING)
    matches = matcher.knnMatch(des1, des2, k=2)
    good = [m for pair in matches if len(pair) == 2 for m, n in (pair,) if m.distance < 0.75 * n.distance]
    if len(good) < 4:
        return 0
    src_pts = np.float32([kp1[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
    dst_pts = np.float32([kp2[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
    _, mask = cv2.findHomography(src_pts, dst_pts, cv2.RANSAC, 5.0)
    return int(mask.sum()) if mask is not None else 0


def compute_multi_prompt_margins(
    vecs: NDArray[np.float32],
    pos_vecs: NDArray[np.float32],
    neg_vecs: NDArray[np.float32],
) -> NDArray[np.float32]:
    """Return max(pos cosine) - max(neg cosine) per image to isolate single negative concepts."""
    img_mat = np.atleast_2d(np.asarray(vecs, dtype=np.float32))
    pos_mat = np.atleast_2d(np.asarray(pos_vecs, dtype=np.float32))
    neg_mat = np.atleast_2d(np.asarray(neg_vecs, dtype=np.float32))
    pos_max = (img_mat @ pos_mat.T).max(axis=1)
    neg_max = (img_mat @ neg_mat.T).max(axis=1)
    return (pos_max - neg_max).astype(np.float32)


FOUR_PILLAR_KEYS: tuple[str, ...] = ("pose", "equipment", "attire", "venue")


def encode_four_pillars(
    embedder: Any,
    sport: str,
) -> dict[str, tuple[NDArray[np.float32], NDArray[np.float32]]]:
    """Embed positive and negative text prompts for pose, equipment, attire, and venue."""
    pillar_defs = FOUR_PILLAR_PROMPTS[sport]
    return {
        key: (
            embedder.embed_texts(list(pillar_defs[key][0])),
            embedder.embed_texts(list(pillar_defs[key][1])),
        )
        for key in FOUR_PILLAR_KEYS
    }


def score_four_pillars(
    vecs: NDArray[np.float32],
    encoded_pillars: dict[str, tuple[NDArray[np.float32], NDArray[np.float32]]],
) -> dict[str, NDArray[np.float32]]:
    """Compute per-pillar margins plus conjunctive min_pillar and mean_pillar scores."""
    out: dict[str, NDArray[np.float32]] = {}
    for key in FOUR_PILLAR_KEYS:
        pos_v, neg_v = encoded_pillars[key]
        out[key] = compute_multi_prompt_margins(vecs, pos_v, neg_v)
    stacked = np.stack([out[key] for key in FOUR_PILLAR_KEYS], axis=0)
    out["min_pillar"] = stacked.min(axis=0).astype(np.float32)
    out["mean_pillar"] = stacked.mean(axis=0).astype(np.float32)
    return out


def is_colorful_photo(image: Image.Image, min_chroma: float = 12.0) -> bool:
    """Reject grayscale, monochrome, or heavily faded sepia archival photos."""
    rgb = ImageOps.exif_transpose(image).convert("RGB")
    arr = np.asarray(rgb, dtype=np.float32)
    chroma = float(np.mean(np.max(arr, axis=2) - np.min(arr, axis=2)))
    return chroma >= min_chroma


def smart_action_square_crop(
    image: Image.Image,
    scorer: Callable[[list[Image.Image]], np.ndarray] | None = None,
    out_size: int = 224,
) -> Image.Image:
    """Produce a distortion-free square crop centered on the highest-scoring action frame."""
    rgb = ImageOps.exif_transpose(image).convert("RGB")
    w, h = rgb.size
    side = min(w, h)
    if max(w, h) / max(1, side) <= 1.06:
        left = (w - side) // 2
        top = (h - side) // 2
        return rgb.crop((left, top, left + side, top + side)).resize(
            (out_size, out_size), Image.Resampling.LANCZOS
        )

    fracs = (0.0, 0.25, 0.5, 0.75, 1.0)
    crops: list[Image.Image] = []
    for frac in fracs:
        if w > h:
            x0 = int(round((w - side) * frac))
            crops.append(rgb.crop((x0, 0, x0 + side, side)))
        else:
            y0 = int(round((h - side) * frac))
            crops.append(rgb.crop((0, y0, side, y0 + side)))

    # Add a slight centered tighter crop on high-res photos so wide shots can focus on action.
    if side >= 320:
        inner = int(round(side * 0.88))
        cx = (w - inner) // 2
        cy = (h - inner) // 2
        crops.append(rgb.crop((cx, cy, cx + inner, cy + inner)))

    if scorer is None:
        chosen = crops[2]  # exact 0.5 center crop
    else:
        scores = np.asarray(scorer(crops), dtype=np.float32).reshape(-1)
        if scores.size != len(crops):
            chosen = crops[2]
        else:
            scores = scores.copy()
            scores[2] += 0.015  # mild preference for natural centered framing
            chosen = crops[int(np.argmax(scores))]

    return chosen.resize((out_size, out_size), Image.Resampling.LANCZOS)


def _title_from_commons_link(link: str) -> str:
    if not link:
        return ""
    parsed = urllib.parse.urlparse(link)
    tail = urllib.parse.unquote(parsed.path.rsplit("/", 1)[-1])
    return tail


def extract_event_key(title: str, author: str = "", link: str = "") -> str:
    """Normalize a Commons/Flickr title & author into a stable event-cluster identifier."""
    raw = title.strip()
    if raw.lower() in GENERIC_TITLES and link:
        raw = _title_from_commons_link(link)

    cleaned = re.sub(r"^(?:File|Image):", "", raw, flags=re.IGNORECASE)
    cleaned = re.sub(r"\.[a-z0-9]{2,5}$", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\b(?:DSC|IMG|DSCF|PANA|PXL|MVIMG)[_-]?\d+\b", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\([^)]*\d+[^)]*\)", " ", cleaned)
    cleaned = re.sub(r"[_/\-]+", " ", cleaned)
    cleaned = re.sub(r"\d+", " ", cleaned)

    tokens = [
        tok.lower()
        for tok in re.findall(r"[A-Za-zÀ-ỹ]+", cleaned)
        if len(tok) >= 3 and tok.lower() not in {"jpg", "jpeg", "png", "file", "commons", "wikimedia"}
    ]
    if not tokens or " ".join(tokens[:2]) in GENERIC_TITLES:
        auth_norm = re.sub(r"[^a-z0-9]+", "_", author.lower()).strip("_")[:24]
        base_tok = "_".join(tokens[:3]) if tokens else "unknown"
        return f"auth_{auth_norm}__{base_tok}" if auth_norm else base_tok
    return "_".join(tokens[:5])


METADATA_BLOCKED_TERMS: tuple[str, ...] = (
    "defense.gov",
    "dvids",
    "virin",
    "warrior games",
    "warriors games",
    "invictus",
    "marine corps",
    "us navy",
    "u.s. navy",
    "us army",
    "u.s. army",
    "air force",
    "soldiers",
    "sailors",
    "marines",
    "wheelchair",
    "driving range",
    "mongolian",
    "traditional",
    "costume",
    "backyard",
    "practice",
    "training",
    "warmup",
    "warm-up",
    "exhibition",
)


def is_blocked_commons_title(title: str, sport: str) -> bool:
    """Return True if a Commons title/filename indicates non-action content or a wrong sport."""
    low = title.lower().strip()
    norm = re.sub(r"[\s\-]+", "_", low)
    if any(low.endswith(ext) or f"{ext}?" in low for ext in BLOCKED_EXTS):
        return True
    if HISTORIC_YEAR_RE.search(low):
        return True

    # Protect legitimate sport phrasing from substring false positives.
    if sport == "field hockey":
        low_for_check = low.replace("field hockey", "").replace("field_hockey", "")
        norm_for_check = norm.replace("field_hockey", "")
    else:
        low_for_check = low
        norm_for_check = norm

    for kw in COMMON_BLOCKED_WORDS:
        kw_space = kw.replace("_", " ")
        if kw in norm_for_check or kw_space in low_for_check:
            return True
    for kw in SPORT_BLOCKED_WORDS.get(sport, ()):
        kw_norm = kw.replace(" ", "_")
        if kw in low_for_check or kw_norm in norm_for_check:
            return True
    return False


def is_blocked_commons_metadata(
    title: str,
    artist: str = "",
    description: str = "",
    categories: str = "",
    sport: str = "",
) -> bool:
    """Reject uploads whose title, author, categories, or description signal non-competition photos."""
    if is_blocked_commons_title(title, sport):
        return True
    blob = " ".join(part for part in (title, artist, description, categories) if part).lower()
    blob_space = re.sub(r"[\s_\-]+", " ", blob)
    for term in METADATA_BLOCKED_TERMS:
        if term in blob or term in blob_space:
            return True
    return False


def is_allowed_license(license_name: str) -> bool:
    """Accept only free CC0 / CC-BY / CC-BY-SA / Public Domain licenses."""
    up = license_name.strip().upper()
    if not up or "NC" in up or "ND" in up or "FAIR USE" in up or "COPYRIGHT" in up:
        return False
    return up.startswith(("CC0", "CC BY", "CC-BY", "PUBLIC DOMAIN", "PD"))


def _cosine_sim(a: NDArray[np.float32] | None, b: NDArray[np.float32] | None) -> float:
    if a is None or b is None:
        return 0.0
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom <= 1e-8:
        return 0.0
    return float(np.dot(a, b) / denom)


def _matches_reference(
    cand: IsolationRecord,
    ref: IsolationRecord,
    *,
    dhash_thresh: int,
    clip_thresh: float,
    orb_thresh: int,
    check_orb: bool,
) -> str | None:
    d_dist = min_pair_dhash_distance(cand.dhash, cand.dhash_mirror, ref.dhash, ref.dhash_mirror)
    if d_dist <= dhash_thresh:
        return "dhash_duplicate"
    clip_sim = _cosine_sim(cand.embedding, ref.embedding)
    if clip_sim >= clip_thresh:
        return "clip_near_duplicate"
    if check_orb and (d_dist <= 18 or clip_sim >= 0.84) and cand.image is not None and ref.image is not None:
        if orb_inlier_count(cand.image, ref.image) >= orb_thresh:
            return "orb_duplicate"
    return None


def filter_candidates_with_isolation(
    candidates: Sequence[IsolationRecord],
    held_out_refs: Sequence[IsolationRecord],
    train_refs: Sequence[IsolationRecord],
    *,
    max_per_event: int = 3,
    max_per_author: int = 5,
    heldout_clip_thresh: float = 0.94,
    train_clip_thresh: float = 0.955,
    check_orb: bool = True,
) -> tuple[list[IsolationRecord], list[tuple[IsolationRecord, str]]]:
    """Filter candidates against held-out splits, kept train photos, and event/author caps."""
    held_events = {r.event_key for r in held_out_refs if r.event_key and not r.event_key.startswith("auth_")}
    event_counts: Counter[str] = Counter()
    author_counts: Counter[str] = Counter()
    accepted: list[IsolationRecord] = []
    rejected: list[tuple[IsolationRecord, str]] = []

    ordered = sorted(candidates, key=lambda c: c.action_score, reverse=True)
    for cand in ordered:
        if cand.event_key and cand.event_key in held_events:
            rejected.append((cand, f"heldout_event_leakage:{cand.event_key}"))
            continue

        reason: str | None = None
        for ref in held_out_refs:
            hit = _matches_reference(
                cand, ref, dhash_thresh=10, clip_thresh=heldout_clip_thresh, orb_thresh=15, check_orb=check_orb
            )
            if hit is not None:
                reason = f"heldout_{hit}"
                break
        if reason is not None:
            rejected.append((cand, reason))
            continue

        for ref in (*train_refs, *accepted):
            hit = _matches_reference(
                cand, ref, dhash_thresh=8, clip_thresh=train_clip_thresh, orb_thresh=18, check_orb=check_orb
            )
            if hit is not None:
                reason = f"train_{hit}"
                break
        if reason is not None:
            rejected.append((cand, reason))
            continue

        if cand.event_key and event_counts[cand.event_key] >= max_per_event:
            rejected.append((cand, f"event_cap_exceeded:{cand.event_key}"))
            continue
        author_key = cand.author.strip().lower()
        if author_key and author_counts[author_key] >= max_per_author:
            rejected.append((cand, f"author_cap_exceeded:{author_key}"))
            continue

        accepted.append(cand)
        if cand.event_key:
            event_counts[cand.event_key] += 1
        if author_key:
            author_counts[author_key] += 1

    return accepted, rejected


# ---------------------------------------------------------------------------
# Dataset loading & Audit
# ---------------------------------------------------------------------------


def _load_rgb_image(path: Path) -> Image.Image:
    with Image.open(path) as im:
        return ImageOps.exif_transpose(im).convert("RGB")


def _find_prediction_csv(project_root: Path) -> Path | None:
    candidates = (
        project_root / "all_sportsnap_outputs/kaggle_2026-11-22/results/ket_qua_du_doan_tat_ca_anh.csv",
        project_root / "backend/data/ket_qua_du_doan_tat_ca_anh.csv",
    )
    for p in candidates:
        if p.is_file():
            return p
    return None


def _load_predictions_map(csv_path: Path | None) -> dict[tuple[str, str, str], dict[str, Any]]:
    mapping: dict[tuple[str, str, str], dict[str, Any]] = {}
    if csv_path is None or not csv_path.is_file():
        return mapping
    with csv_path.open(encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            split = row.get("split", "").strip()
            sport = row.get("thuc_te", "").strip()
            fname = Path(row.get("file", "").replace("\\", "/")).name
            if split and sport and fname:
                mapping[(split, sport, fname)] = {
                    "pred": row.get("du_doan", "").strip(),
                    "conf": float(row.get("do_tin_cay", "0") or 0.0),
                }
    return mapping


def _load_attribution_map(csv_path: Path) -> dict[str, dict[str, str]]:
    mapping: dict[str, dict[str, str]] = {}
    if not csv_path.is_file():
        return mapping
    with csv_path.open(encoding="utf-8-sig", newline="") as fh:
        for row in csv.DictReader(fh):
            key = row.get("file", "").replace("\\", "/").strip()
            if key:
                mapping[key] = {
                    "title": row.get("tieu_de", "").strip(),
                    "link": row.get("link", "").strip(),
                    "license": row.get("giay_phep", "").strip(),
                    "author": row.get("tac_gia", "").strip(),
                }
    return mapping


def _load_eval_realworld_items(project_root: Path, sport: str) -> list[tuple[Path, str]]:
    manifest_path = project_root / "eval_realworld/manifest.json"
    if not manifest_path.is_file():
        return []
    raw = json.loads(manifest_path.read_text(encoding="utf-8"))
    entries = raw.get("items", []) if isinstance(raw, dict) else raw
    out: list[tuple[Path, str]] = []
    for it in entries:
        if it.get("expected") != sport:
            continue
        title = str(it.get("title", ""))
        paths: list[str] = []
        if it.get("path"):
            paths.append(str(it["path"]))
        if isinstance(it.get("frames"), list):
            paths.extend(str(x) for x in it["frames"])
        for raw_p in paths:
            p = Path(raw_p)
            if not p.is_file():
                p = project_root / "eval_realworld" / raw_p
            if p.is_file():
                out.append((p, title))
    return out


def _build_clip_embedder():
    from sportsnap_lib.embedder import FastEmbedClipEmbedder

    return FastEmbedClipEmbedder()


def _load_split_records(
    dataset_root: Path,
    ext_root: Path,
    project_root: Path,
    sport: str,
    embedder: Any,
    attr_map: dict[str, dict[str, str]],
) -> dict[str, list[IsolationRecord]]:
    pos_prompt, neg_prompt = CLIP_PROMPTS[sport]
    prompt_vecs = embedder.embed_texts([pos_prompt, neg_prompt])
    pos_vec, neg_vec = prompt_vecs[0], prompt_vecs[1]

    records_by_split: dict[str, list[IsolationRecord]] = defaultdict(list)
    raw_items: list[tuple[str, Path, str, str, str]] = []

    for split in ("train", "valid", "test"):
        split_dir = dataset_root / split / sport
        if not split_dir.is_dir():
            continue
        for p in sorted(split_dir.iterdir()):
            if p.is_file() and p.suffix.lower() in IMAGE_EXTS:
                rel = f"{split}/{sport}/{p.name}"
                meta = attr_map.get(rel, {})
                ev_key = extract_event_key(
                    meta.get("title", ""), meta.get("author", ""), meta.get("link", "")
                ) if meta else ""
                raw_items.append((split, p, rel, ev_key, meta.get("author", "")))

    ext_dir = ext_root / sport
    if ext_dir.is_dir():
        for p in sorted(ext_dir.iterdir()):
            if p.is_file() and p.suffix.lower() in IMAGE_EXTS:
                rel = f"anh-ngoai/{sport}/{p.name}"
                meta = attr_map.get(rel, {})
                ev_key = extract_event_key(
                    meta.get("title", ""), meta.get("author", ""), meta.get("link", "")
                ) if meta else ""
                raw_items.append(("anh-ngoai", p, rel, ev_key, meta.get("author", "")))

    for p, title in _load_eval_realworld_items(project_root, sport):
        ev_key = extract_event_key(title, "")
        raw_items.append(("eval_realworld", p, str(p), ev_key, ""))

    pil_images = [_load_rgb_image(p) for _, p, _, _, _ in raw_items]
    embeddings = embedder.embed_images(pil_images)
    for idx, (split, p, rel, ev_key, author) in enumerate(raw_items):
        im = pil_images[idx]
        emb = embeddings[idx]
        action_margin = float(np.dot(emb, pos_vec) - np.dot(emb, neg_vec))
        records_by_split[split].append(
            IsolationRecord(
                image=im,
                embedding=emb,
                dhash=compute_dhash(im),
                dhash_mirror=compute_dhash(ImageOps.mirror(im)),
                event_key=ev_key,
                author=author,
                action_score=action_margin,
                identifier=rel,
                meta={"path": str(p), "filename": p.name, "colorful": is_colorful_photo(im)},
            )
        )
    return records_by_split


def _connected_components(n: int, adjacency: list[list[int]]) -> list[list[int]]:
    seen = [False] * n
    comps: list[list[int]] = []
    for start in range(n):
        if seen[start]:
            continue
        stack = [start]
        seen[start] = True
        comp: list[int] = []
        while stack:
            node = stack.pop()
            comp.append(node)
            for nxt in adjacency[node]:
                if not seen[nxt]:
                    seen[nxt] = True
                    stack.append(nxt)
        comps.append(comp)
    return comps


def run_audit(
    *,
    project_root: Path = PROJECT_ROOT,
    classes: Sequence[str] = ALL_TARGET_CLASSES,
    action_margin_threshold: float = 0.015,
    max_train_per_event: int = 8,
    max_train_per_author: int = 12,
    use_cache: bool = True,
) -> dict[str, Any]:
    """Audit train/valid/test of target classes without touching dataset files."""
    dataset_root = project_root / "datasets/sports-classification"
    ext_root = project_root / "datasets/anh-ngoai"
    attr_map = _load_attribution_map(project_root / "datasets/nguon_anh_them.csv")
    preds_map = _load_predictions_map(_find_prediction_csv(project_root))

    review_dir = project_root / "datasets/_review"
    cached_classes: dict[str, Any] = {}
    if use_cache:
        for cache_name in ("weak7_audit.json", "weak4_audit.json"):
            cpath = review_dir / cache_name
            if cpath.is_file():
                try:
                    cdata = json.loads(cpath.read_text(encoding="utf-8"))
                    for k, v in (cdata.get("classes") or {}).items():
                        if k not in cached_classes:
                            cached_classes[k] = v
                except Exception:
                    pass

    embedder = None
    report: dict[str, Any] = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "weak_classes": list(classes),
        "classes": {},
    }

    for sport in classes:
        if use_cache and sport in cached_classes and sport in WEAK_CLASSES:
            report["classes"][sport] = cached_classes[sport]
            continue
        if use_cache and sport in cached_classes and (review_dir / "weak7_audit.json").is_file():
            report["classes"][sport] = cached_classes[sport]
            continue

        if embedder is None:
            embedder = _build_clip_embedder()
        splits = _load_split_records(dataset_root, ext_root, project_root, sport, embedder, attr_map)
        held_out = (
            splits["valid"] + splits["test"] + splits["anh-ngoai"] + splits["eval_realworld"]
        )
        train_recs = splits["train"]

        reasons_by_id: dict[str, list[str]] = defaultdict(list)

        # 1. Prediction, low-confidence, banned source, and non-action / monochrome checks across splits
        for split in ("train", "valid", "test"):
            for rec in splits[split]:
                fname = rec.meta["filename"]
                pred_info = preds_map.get((split, sport, fname))
                if pred_info is not None:
                    if pred_info["pred"] != sport:
                        reasons_by_id[rec.identifier].append(
                            f"mispredicted:{pred_info['pred']}({pred_info['conf']:.1f}%)"
                        )
                    elif split == "train" and pred_info["conf"] < 40.0:
                        reasons_by_id[rec.identifier].append(
                            f"very_low_conf({pred_info['conf']:.1f}%)"
                        )
                meta_src = attr_map.get(rec.identifier, {})
                src_blob = (meta_src.get("title", "") + " " + meta_src.get("link", "")).lower()
                if (
                    "huggingface.co" in src_blob
                    or "olympic-vision" in src_blob
                    or "olympic vision" in src_blob
                ):
                    reasons_by_id[rec.identifier].append("banned_third_party_source(olympic-vision)")
                if not rec.meta["colorful"]:
                    reasons_by_id[rec.identifier].append("monochrome_or_sepia")
                if rec.action_score < action_margin_threshold:
                    reasons_by_id[rec.identifier].append(
                        f"non_action_clip({rec.action_score:+.3f})"
                    )

        # 2. Cross-split leakage: train vs held_out (valid/test/anh-ngoai/eval_realworld)
        if train_recs and held_out:
            t_mat = np.stack([r.embedding for r in train_recs])
            h_mat = np.stack([r.embedding for r in held_out])
            sim_mat = t_mat @ h_mat.T
            for i, trec in enumerate(train_recs):
                for j, href in enumerate(held_out):
                    d_dist = min_pair_dhash_distance(
                        trec.dhash, trec.dhash_mirror, href.dhash, href.dhash_mirror
                    )
                    clip_sim = float(sim_mat[i, j])
                    same_real_event = (
                        bool(trec.event_key)
                        and not trec.event_key.startswith("auth_")
                        and trec.event_key == href.event_key
                    )
                    if d_dist <= 10 or clip_sim >= 0.94 or same_real_event:
                        reasons_by_id[trec.identifier].append(
                            f"cross_split_leakage:{href.identifier}(clip={clip_sim:.2f},dhash={d_dist})"
                        )
                        break
                    if (d_dist <= 16 or clip_sim >= 0.90) and trec.image is not None and href.image is not None:
                        inliers = orb_inlier_count(trec.image, href.image)
                        if inliers >= 15:
                            reasons_by_id[trec.identifier].append(
                                f"cross_split_leakage_orb:{href.identifier}(inliers={inliers})"
                            )
                            break

        # 3. Train event overclustering (> max_train_per_event for named events, > max_train_per_author for author bursts)
        n_tr = len(train_recs)
        if n_tr > 0:
            t_mat = np.stack([r.embedding for r in train_recs])
            self_sim = t_mat @ t_mat.T
            adj: list[list[int]] = [[] for _ in range(n_tr)]
            ev_groups: dict[str, list[int]] = defaultdict(list)
            for idx, rec in enumerate(train_recs):
                if rec.event_key:
                    ev_groups[rec.event_key].append(idx)
            for ev_key, idxs in ev_groups.items():
                cap = max_train_per_author if ev_key.startswith("auth_") else max_train_per_event
                if len(idxs) > cap:
                    for a, b in zip(idxs, idxs[1:]):
                        adj[a].append(b)
                        adj[b].append(a)
            for i in range(n_tr):
                for j in range(i + 1, n_tr):
                    if float(self_sim[i, j]) >= 0.955 or min_pair_dhash_distance(
                        train_recs[i].dhash,
                        train_recs[i].dhash_mirror,
                        train_recs[j].dhash,
                        train_recs[j].dhash_mirror,
                    ) <= 10:
                        adj[i].append(j)
                        adj[j].append(i)

            for comp in _connected_components(n_tr, adj):
                comp_keys = [train_recs[idx].event_key for idx in comp if train_recs[idx].event_key]
                is_auth_only = bool(comp_keys) and all(k.startswith("auth_") for k in comp_keys)
                cap = max_train_per_author if is_auth_only else max_train_per_event
                if len(comp) <= cap:
                    continue
                scored = []
                for idx in comp:
                    rec = train_recs[idx]
                    pinfo = preds_map.get(("train", sport, rec.meta["filename"]), {"conf": 50.0})
                    keep_score = rec.action_score + float(pinfo["conf"]) / 200.0
                    scored.append((keep_score, idx))
                scored.sort(reverse=True)
                for _, drop_idx in scored[cap:]:
                    rec = train_recs[drop_idx]
                    reasons_by_id[rec.identifier].append(
                        f"event_overcluster(size={len(comp)},cap={cap})"
                    )

        flagged_items: list[dict[str, Any]] = []
        split_flagged_counts: Counter[str] = Counter()
        for split in ("train", "valid", "test"):
            for rec in splits[split]:
                reasons = reasons_by_id.get(rec.identifier)
                if not reasons:
                    continue
                fname = rec.meta["filename"]
                pinfo = preds_map.get((split, sport, fname), {"pred": "", "conf": 0.0})
                split_flagged_counts[split] += 1
                flagged_items.append(
                    {
                        "split": split,
                        "sport": sport,
                        "filename": fname,
                        "rel_path": rec.identifier,
                        "pred": pinfo["pred"],
                        "conf": pinfo["conf"],
                        "action_score": round(rec.action_score, 4),
                        "colorful": rec.meta["colorful"],
                        "event_key": rec.event_key,
                        "author": rec.author,
                        "reasons": reasons,
                    }
                )

        report["classes"][sport] = {
            "counts": {sp: len(splits[sp]) for sp in ("train", "valid", "test", "anh-ngoai")},
            "flagged_counts": {sp: split_flagged_counts[sp] for sp in ("train", "valid", "test")},
            "total_flagged": len(flagged_items),
            "flagged": flagged_items,
        }

    review_dir.mkdir(parents=True, exist_ok=True)
    out_path = review_dir / ("weak7_audit.json" if len(list(classes)) > 4 else "weak4_audit.json")
    out_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    return report


# ---------------------------------------------------------------------------
# Wikimedia Commons Staging
# ---------------------------------------------------------------------------


def _commons_request(params: dict[str, str], max_retries: int = 4) -> dict[str, Any]:
    url = f"https://commons.wikimedia.org/w/api.php?{urllib.parse.urlencode(params)}"
    for attempt in range(max_retries):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 500, 502, 503, 504) and attempt + 1 < max_retries:
                retry_after = exc.headers.get("Retry-After") if exc.headers else None
                wait_sec = 2.0 * (2**attempt)
                if retry_after is not None:
                    try:
                        wait_sec = min(60.0, max(2.0, float(retry_after)))
                    except (TypeError, ValueError):
                        pass
                time.sleep(wait_sec)
                continue
            raise
    raise RuntimeError("Commons API request exhausted retries.")


def _search_commons_sport(
    sport: str,
    seen_urls: set[str],
    *,
    min_pool: int = 140,
    held_events: set[str] | None = None,
) -> list[dict[str, str]]:
    pool: list[dict[str, str]] = []
    seen_titles: set[str] = set()
    pool_event_counts: Counter[str] = Counter()
    pool_author_counts: Counter[str] = Counter()
    offsets = (0, 50, 100, 150)

    for offset in offsets:
        if len(pool) >= min_pool:
            break
        for query in SEARCH_QUERIES[sport]:
            if len(pool) >= min_pool:
                break
            data = _commons_request(
                {
                    "action": "query",
                    "format": "json",
                    "generator": "search",
                    "gsrnamespace": "6",
                    "gsrsearch": f"{query} filetype:bitmap",
                    "gsrlimit": "50",
                    "gsroffset": str(offset),
                    "prop": "imageinfo",
                    "iiprop": "url|mime|size|extmetadata",
                    "iiextmetadatafilter": "LicenseShortName|Artist|Categories|ImageDescription",
                    "iiurlwidth": "640",
                }
            )
            time.sleep(1.5)  # respectful rate limit per Wikimedia policy
            pages = (data.get("query") or {}).get("pages") or {}
            for page in pages.values():
                title = str(page.get("title", "")).strip()
                if not title or title in seen_titles:
                    continue
                infos = page.get("imageinfo") or []
                if not infos:
                    continue
                info = infos[0]
                mime = str(info.get("mime", ""))
                if mime not in {"image/jpeg", "image/png", "image/webp"}:
                    continue
                width = int(info.get("width") or 0)
                height = int(info.get("height") or 0)
                if min(width, height) < 300 or max(width, height) / max(1, min(width, height)) > 2.0:
                    continue

                extmeta = info.get("extmetadata") or {}
                lic = str((extmeta.get("LicenseShortName") or {}).get("value") or "").strip()
                if not is_allowed_license(lic):
                    continue
                artist_raw = str((extmeta.get("Artist") or {}).get("value") or "").strip()
                artist = (re.sub(r"<[^>]+>", " ", artist_raw).strip() or "Wikimedia Commons contributor")[:120]
                cats_raw = str((extmeta.get("Categories") or {}).get("value") or "").strip()
                categories = re.sub(r"<[^>]+>", " ", cats_raw).strip()
                desc_raw = str((extmeta.get("ImageDescription") or {}).get("value") or "").strip()
                description = re.sub(r"<[^>]+>", " ", desc_raw).strip()
                if is_blocked_commons_metadata(title, artist, description, categories, sport):
                    continue
                desc_url = str(info.get("descriptionurl") or "").strip()
                thumb_url = str(info.get("thumburl") or info.get("url") or "").strip()
                if not thumb_url:
                    continue
                base_url = thumb_url.split("?")[0]
                if base_url in seen_urls or (desc_url and desc_url in seen_urls):
                    continue

                link = desc_url or f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}"
                ev_key = extract_event_key(title, artist, link)
                if held_events and ev_key and not ev_key.startswith("auth_") and ev_key in held_events:
                    continue
                if ev_key and pool_event_counts[ev_key] >= 4:
                    continue
                artist_key = artist.strip().lower()
                if artist_key and pool_author_counts[artist_key] >= 7:
                    continue

                seen_titles.add(title)
                if ev_key:
                    pool_event_counts[ev_key] += 1
                if artist_key:
                    pool_author_counts[artist_key] += 1
                pool.append(
                    {
                        "title": title,
                        "thumb_url": thumb_url,
                        "link": link,
                        "license": lic,
                        "author": artist,
                    }
                )
    return pool


def _download_rgb(url: str, max_retries: int = 3) -> Image.Image | None:
    for attempt in range(max_retries):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                raw = resp.read()
            with Image.open(io.BytesIO(raw)) as src:
                rgb = ImageOps.exif_transpose(src).convert("RGB")
                if min(rgb.size) < 224:
                    return None
                return rgb.copy()
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 500, 502, 503, 504) and attempt + 1 < max_retries:
                time.sleep(1.5 * (2**attempt))
                continue
            return None
        except Exception:
            return None
    return None


def _download_rgb_batch(
    urls: Sequence[str],
    *,
    max_workers: int = 3,
    min_interval: float = 0.35,
) -> list[Image.Image | None]:
    """Download thumbnails with bounded concurrency and a shared request interval."""
    if not urls:
        return []
    lock = threading.Lock()
    next_slot = [0.0]

    def _fetch(url: str) -> Image.Image | None:
        with lock:
            now = time.monotonic()
            scheduled = max(now, next_slot[0])
            next_slot[0] = scheduled + min_interval
        delay = scheduled - now
        if delay > 0:
            time.sleep(delay)
        return _download_rgb(url)

    with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as executor:
        return list(executor.map(_fetch, urls))


def _render_review_html(
    audit_report: dict[str, Any],
    staged_by_sport: dict[str, list[dict[str, Any]]],
    out_path: Path,
) -> None:
    sports_order = list(audit_report.get("classes", {}).keys()) or list(ALL_TARGET_CLASSES)
    sections: list[str] = []
    nav_pills: list[str] = []
    for sport in sports_order:
        slug = SPORT_SLUGS[sport]
        cls_audit = audit_report["classes"][sport]
        flagged = cls_audit["flagged"]
        cands = staged_by_sport.get(sport, [])
        nav_pills.append(
            f'<a class="nav-pill" href="#sec-{slug}">{html.escape(sport)} (-{len(flagged)}/+{len(cands)})</a>'
        )

        flagged_cards = []
        for idx, item in enumerate(flagged):
            rel = item["rel_path"]
            reasons_html = "".join(f"<span class='tag'>{html.escape(r)}</span>" for r in item["reasons"])
            flagged_cards.append(
                f"""
                <label class="card bad-card">
                  <input type="checkbox" class="rem-chk" data-sport="{html.escape(sport)}"
                         data-split="{html.escape(item['split'])}" data-file="{html.escape(item['filename'])}" checked>
                  <img src="../sports-classification/{html.escape(rel)}" loading="lazy" alt="{html.escape(rel)}">
                  <div class="meta">
                    <div class="row"><b>{html.escape(item['split'].upper())}</b> · {html.escape(item['filename'])}</div>
                    <div class="sub">Model: {html.escape(item['pred'] or 'N/A')} ({item['conf']:.1f}%) · CLIP: {item['action_score']:+.3f}</div>
                    <div class="tags">{reasons_html}</div>
                  </div>
                </label>"""
            )

        preselect_limit = max(0, cls_audit["total_flagged"])
        cand_cards = []
        for idx, cand in enumerate(cands):
            checked_attr = "checked" if idx < preselect_limit else ""
            pillar_line = ""
            if "min_pillar_score" in cand:
                pillar_line = (
                    f"<div class=\"sub\">4 trụ: T.thế {float(cand.get('pose_score', 0.0)):+.3f}"
                    f" · D.cụ {float(cand.get('equipment_score', 0.0)):+.3f}"
                    f" · T.phục {float(cand.get('attire_score', 0.0)):+.3f}"
                    f" · Sân {float(cand.get('venue_score', 0.0)):+.3f}</div>"
                )
            cand_cards.append(
                f"""
                <label class="card good-card">
                  <input type="checkbox" class="add-chk" data-sport="{html.escape(sport)}"
                         data-cand="{html.escape(cand['cand_id'])}"
                         data-file="{html.escape(cand['staged_file'])}" {checked_attr}>
                  <img src="../_moi_tai/{slug}_clean_v1/{html.escape(cand['staged_file'])}" loading="lazy" alt="{html.escape(cand['title'])}">
                  <div class="meta">
                    <div class="row"><b>{html.escape(cand['cand_id'])}</b> · CLIP {float(cand['action_score']):+.3f}</div>
                    {pillar_line}
                    <div class="sub"><a href="{html.escape(cand['source_url'])}" target="_blank" rel="noopener">{html.escape(cand['title'][:58])}</a></div>
                    <div class="sub">{html.escape(cand['license'])} · {html.escape(cand['author'][:36])}</div>
                    <div class="sub">Event: <code>{html.escape(cand['event_key'])}</code></div>
                  </div>
                </label>"""
            )

        fc = cls_audit["flagged_counts"]
        sections.append(
            f"""
            <section class="sport-sec" id="sec-{slug}">
              <h2>{html.escape(sport.upper())}</h2>
              <p class="summary" id="sum-{slug}">
                Flagged: <b>{fc.get('train', 0)}</b> train, <b>{fc.get('valid', 0)}</b> valid, <b>{fc.get('test', 0)}</b> test
                (tổng <b>{cls_audit['total_flagged']}</b>) · Ứng viên sạch đã tải: <b>{len(cands)}</b>
              </p>
              <h3>1. Ảnh đề xuất loại sang <code>_loai_bo/</code> ({len(flagged)} ảnh)</h3>
              <div class="grid">{''.join(flagged_cards) or '<p>Không có ảnh lỗi.</p>'}</div>
              <h3>2. Ảnh ứng viên mới trong <code>_moi_tai/{slug}_clean_v1/</code> ({len(cands)} ảnh — đã chọn sẵn {min(preselect_limit, len(cands))} ảnh)</h3>
              <div class="grid">{''.join(cand_cards) or '<p>Chưa tải được ứng viên.</p>'}</div>
            </section>"""
        )

    html_doc = f"""<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <title>Duyệt {len(sports_order)} lớp yếu — SportSnap</title>
  <style>
    body {{ font-family: system-ui, -apple-system, sans-serif; margin: 20px; background: #0f172a; color: #e2e8f0; }}
    header {{ position: sticky; top: 0; z-index: 10; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 14px 18px; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin-bottom: 20px; }}
    .nav-pills {{ display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }}
    .nav-pill {{ background: #0f172a; border: 1px solid #475569; color: #cbd5e1; border-radius: 99px; padding: 3px 10px; font-size: 12px; text-decoration: none; }}
    .nav-pill:hover {{ border-color: #38bdf8; color: #38bdf8; }}
    button {{ background: #10b981; color: #022c22; font-weight: 700; border: 0; border-radius: 8px; padding: 10px 16px; cursor: pointer; }}
    button:hover {{ background: #34d399; }}
    .sport-sec {{ background: #111827; border: 1px solid #1f2937; border-radius: 14px; padding: 18px; margin-bottom: 28px; }}
    .grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }}
    .card {{ display: flex; flex-direction: column; gap: 6px; background: #1e293b; border: 2px solid #334155; border-radius: 10px; padding: 8px; cursor: pointer; }}
    .card:has(input:checked).bad-card {{ border-color: #ef4444; background: #2d161b; }}
    .card:has(input:checked).good-card {{ border-color: #10b981; background: #0f2922; }}
    .card img {{ width: 100%; aspect-ratio: 1 / 1; object-fit: cover; border-radius: 6px; }}
    .meta {{ font-size: 12px; line-height: 1.4; }}
    .sub {{ color: #94a3b8; word-break: break-word; }}
    .sub a {{ color: #38bdf8; text-decoration: none; }}
    .tags {{ display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }}
    .tag {{ background: #7f1d1d; color: #fecaca; padding: 2px 6px; border-radius: 99px; font-size: 10px; }}
  </style>
</head>
<body>
  <header>
    <div>
      <strong>SportSnap — Bảng Duyệt Bằng Mắt {len(sports_order)} Lớp Cần Cải Thiện</strong>
      <div style="font-size:13px;color:#94a3b8;">Tick ảnh lỗi cần bỏ (đỏ) và ảnh mới duyệt gộp (xanh), sau đó bấm Xuất JSON.</div>
      <nav class="nav-pills">{''.join(nav_pills)}</nav>
    </div>
    <button id="export-btn" type="button">Xuất file approved_weak7_plan.json</button>
  </header>
  {''.join(sections)}
  <script>
    document.getElementById('export-btn').addEventListener('click', () => {{
      const sports = {json.dumps(sports_order)};
      const plan = {{ approved_by_human: true, exported_at: new Date().toISOString(), classes: {{}} }};
      for (const sp of sports) {{
        const removals = [...document.querySelectorAll(`.rem-chk[data-sport="${{sp}}"]:checked`)].map(el => ({{
          split: el.dataset.split,
          filename: el.dataset.file
        }}));
        const additions = [...document.querySelectorAll(`.add-chk[data-sport="${{sp}}"]:checked`)].map(el => ({{
          cand_id: el.dataset.cand,
          staged_file: el.dataset.file
        }}));
        plan.classes[sp] = {{ removals, additions }};
      }}
      const blob = new Blob([JSON.stringify(plan, null, 2)], {{ type: 'application/json' }});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'approved_weak7_plan.json';
      a.click();
    }});
  </script>
</body>
</html>"""
    out_path.write_text(html_doc, encoding="utf-8")


def run_stage(
    *,
    project_root: Path = PROJECT_ROOT,
    classes: Sequence[str] = ALL_TARGET_CLASSES,
    target_per_sport: dict[str, int] | int | None = None,
) -> dict[str, Any]:
    """Download, 4-pillar smart-crop, isolate, and stage clean tournament replacements into datasets/_moi_tai/."""
    target_list = list(classes)
    audit_path = project_root / ("datasets/_review/weak7_audit.json" if len(target_list) > 4 else "datasets/_review/weak4_audit.json")
    audit_report: dict[str, Any] | None = None
    if audit_path.is_file():
        loaded = json.loads(audit_path.read_text(encoding="utf-8"))
        if all(sp in (loaded.get("classes") or {}) for sp in target_list):
            audit_report = loaded
    if audit_report is None:
        audit_report = run_audit(project_root=project_root, classes=target_list)

    attr_map = _load_attribution_map(project_root / "datasets/nguon_anh_them.csv")
    merged_urls = {v["link"].split("?")[0] for v in attr_map.values() if v.get("link")}
    seen_urls = set(merged_urls)
    ext_sources = project_root / "datasets/anh-ngoai/sources.csv"
    if ext_sources.is_file():
        with ext_sources.open(encoding="utf-8-sig", newline="") as fh:
            for r in csv.DictReader(fh):
                if r.get("source_url"):
                    seen_urls.add(r["source_url"].split("?")[0])

    embedder = _build_clip_embedder()
    dataset_root = project_root / "datasets/sports-classification"
    ext_root = project_root / "datasets/anh-ngoai"
    moi_tai_root = project_root / "datasets/_moi_tai"
    moi_tai_root.mkdir(parents=True, exist_ok=True)

    staged_summary: dict[str, list[dict[str, Any]]] = {}

    for sport in target_list:
        slug = SPORT_SLUGS[sport]
        cls_audit = audit_report["classes"][sport]
        if isinstance(target_per_sport, dict):
            target_count = int(target_per_sport.get(sport, 25))
        elif isinstance(target_per_sport, int):
            target_count = target_per_sport
        else:
            target_count = 60 if sport == "archery" else max(30, min(55, int(cls_audit["total_flagged"] * 1.25) + 8))

        splits = _load_split_records(dataset_root, ext_root, project_root, sport, embedder, attr_map)
        held_out = splits["valid"] + splits["test"] + splits["anh-ngoai"] + splits["eval_realworld"]
        # Isolate against ALL current on-disk train images so zero duplicates with existing train can be staged.
        kept_train = list(splits["train"])

        pos_prompts, neg_prompts = ACTION_MULTI_PROMPTS[sport]
        pos_vecs = embedder.embed_texts(list(pos_prompts))
        neg_vecs = embedder.embed_texts(list(neg_prompts))
        encoded_pillars = encode_four_pillars(embedder, sport)

        def crop_scorer(crops: list[Image.Image]) -> np.ndarray:
            vecs = embedder.embed_images(crops)
            return score_four_pillars(vecs, encoded_pillars)["min_pillar"]

        min_chroma = 16.0
        out_dir = moi_tai_root / f"{slug}_clean_v1"
        out_dir.mkdir(parents=True, exist_ok=True)
        existing_manifest_path = out_dir / "candidates_manifest.json"
        already_staged_urls: set[str] = set()
        preserved_records: list[IsolationRecord] = []
        existing_new_raw: list[IsolationRecord] = []

        if existing_manifest_path.is_file():
            existing_rows = json.loads(existing_manifest_path.read_text(encoding="utf-8"))
            pre_items: list[tuple[dict[str, Any], Image.Image, bool]] = []
            for row in existing_rows:
                src_url = str(row.get("source_url") or "").strip()
                base_src_url = src_url.split("?")[0] if src_url else ""
                if base_src_url:
                    already_staged_urls.add(base_src_url)
                title = str(row.get("title") or "").strip()
                author = str(row.get("author") or "").strip()
                staged_fname = str(row.get("staged_file") or "").strip()
                img_path = out_dir / staged_fname
                if not img_path.is_file():
                    continue
                is_already_merged = bool(base_src_url and base_src_url in merged_urls)
                if not is_already_merged and is_blocked_commons_metadata(title, author, sport=sport):
                    continue
                im_disk = _load_rgb_image(img_path).copy()
                if not is_colorful_photo(im_disk, min_chroma=min_chroma):
                    continue
                pre_items.append((row, im_disk, is_already_merged))
            if pre_items:
                pre_vecs = embedder.embed_images([im_disk for _, im_disk, _ in pre_items])
                pre_margins = compute_multi_prompt_margins(pre_vecs, pos_vecs, neg_vecs)
                pre_pillars = score_four_pillars(pre_vecs, encoded_pillars)
                for idx, (row, im_disk, is_already_merged) in enumerate(pre_items):
                    score = float(pre_margins[idx])
                    min_p = float(pre_pillars["min_pillar"][idx])
                    mean_p = float(pre_pillars["mean_pillar"][idx])
                    if not is_already_merged and (min_p < 0.010 or mean_p < 0.030 or score < 0.020):
                        continue
                    meta_item = {
                        "title": str(row.get("title") or ""),
                        "link": str(row.get("source_url") or ""),
                        "license": str(row.get("license") or ""),
                        "author": str(row.get("author") or ""),
                        "pose_score": float(pre_pillars["pose"][idx]),
                        "equipment_score": float(pre_pillars["equipment"][idx]),
                        "attire_score": float(pre_pillars["attire"][idx]),
                        "venue_score": float(pre_pillars["venue"][idx]),
                        "min_pillar_score": min_p,
                    }
                    ev_key = str(row.get("event_key") or "") or extract_event_key(
                        meta_item["title"], meta_item["author"], meta_item["link"]
                    )
                    rec = IsolationRecord(
                        image=im_disk,
                        embedding=pre_vecs[idx],
                        dhash=compute_dhash(im_disk),
                        dhash_mirror=compute_dhash(ImageOps.mirror(im_disk)),
                        event_key=ev_key,
                        author=meta_item["author"],
                        action_score=score,
                        identifier=meta_item["title"],
                        meta=meta_item,
                    )
                    if is_already_merged:
                        preserved_records.append(rec)
                    else:
                        existing_new_raw.append(rec)

        accepted_new_existing, _ = filter_candidates_with_isolation(
            existing_new_raw, held_out, kept_train, max_per_event=3, max_per_author=5, check_orb=True
        )
        raw_candidates: list[IsolationRecord] = list(accepted_new_existing)
        total_have = len(preserved_records) + len(accepted_new_existing)
        held_events = {
            r.event_key for r in held_out if r.event_key and not r.event_key.startswith("auth_")
        }

        if total_have < target_count:
            needed_gap = max(1, target_count - total_have)
            print(
                f"[STAGE] {sport}: preserved={len(preserved_records)}, staged_new={len(accepted_new_existing)}; "
                f"searching Commons tournaments for +{needed_gap} (total_target={target_count})...",
                flush=True,
            )
            pool = _search_commons_sport(
                sport,
                seen_urls | already_staged_urls,
                min_pool=max(90, needed_gap * 6),
                held_events=held_events,
            )
            raw_limit = len(accepted_new_existing) + max(18, needed_gap * 2)
            for start in range(0, len(pool), 12):
                if len(raw_candidates) >= raw_limit:
                    break
                chunk = pool[start : start + 12]
                downloaded = _download_rgb_batch([it["thumb_url"] for it in chunk], max_workers=3, min_interval=0.35)
                for item, im in zip(chunk, downloaded):
                    if len(raw_candidates) >= raw_limit:
                        break
                    if im is None or not is_colorful_photo(im, min_chroma=min_chroma):
                        continue
                    cropped = smart_action_square_crop(im, scorer=crop_scorer, out_size=224)
                    if not is_colorful_photo(cropped, min_chroma=min_chroma):
                        continue
                    emb = embedder.embed_images([cropped])[0]
                    score = float(compute_multi_prompt_margins(emb[None, :], pos_vecs, neg_vecs)[0])
                    p_res = score_four_pillars(emb[None, :], encoded_pillars)
                    min_p = float(p_res["min_pillar"][0])
                    mean_p = float(p_res["mean_pillar"][0])
                    if min_p < 0.010 or mean_p < 0.030 or score < 0.020:
                        continue
                    ev_key = extract_event_key(item["title"], item["author"], item["link"])
                    raw_candidates.append(
                        IsolationRecord(
                            image=cropped,
                            embedding=emb,
                            dhash=compute_dhash(cropped),
                            dhash_mirror=compute_dhash(ImageOps.mirror(cropped)),
                            event_key=ev_key,
                            author=item["author"],
                            action_score=score,
                            identifier=item["title"],
                            meta={
                                **item,
                                "pose_score": float(p_res["pose"][0]),
                                "equipment_score": float(p_res["equipment"][0]),
                                "attire_score": float(p_res["attire"][0]),
                                "venue_score": float(p_res["venue"][0]),
                                "min_pillar_score": min_p,
                            },
                        )
                    )

            accepted_new, _ = filter_candidates_with_isolation(
                raw_candidates, held_out, kept_train, max_per_event=3, max_per_author=5, check_orb=True
            )
            accepted_new = accepted_new[: max(0, target_count - len(preserved_records))]
            accepted = preserved_records + accepted_new
            print(
                f"[STAGE] {sport}: pool={len(pool)}, raw_new={len(raw_candidates)}, added_new={len(accepted_new)}, total={len(accepted)}",
                flush=True,
            )
        else:
            accepted = (preserved_records + accepted_new_existing)[: max(len(preserved_records), target_count)]
            print(
                f"[STAGE] {sport}: preserved={len(preserved_records)}, staged_new={len(accepted_new_existing)} (zero downloads)",
                flush=True,
            )

        for old_jpg in out_dir.glob("cand_*.jpg"):
            old_jpg.unlink()

        manifest_rows: list[dict[str, Any]] = []
        for idx, rec in enumerate(accepted, start=1):
            cand_id = f"cand_{idx:03d}"
            fname = f"{cand_id}.jpg"
            assert rec.image is not None
            rec.image.save(out_dir / fname, format="JPEG", quality=93)
            manifest_rows.append(
                {
                    "cand_id": cand_id,
                    "sport": sport,
                    "staged_file": fname,
                    "title": rec.meta["title"],
                    "source_url": rec.meta["link"],
                    "license": rec.meta["license"],
                    "author": rec.meta["author"],
                    "event_key": rec.event_key,
                    "action_score": f"{rec.action_score:.4f}",
                    "pose_score": f"{rec.meta.get('pose_score', 0.0):.4f}",
                    "equipment_score": f"{rec.meta.get('equipment_score', 0.0):.4f}",
                    "attire_score": f"{rec.meta.get('attire_score', 0.0):.4f}",
                    "venue_score": f"{rec.meta.get('venue_score', 0.0):.4f}",
                    "min_pillar_score": f"{rec.meta.get('min_pillar_score', 0.0):.4f}",
                }
            )

        csv_path = out_dir / "candidates_manifest.csv"
        with csv_path.open("w", encoding="utf-8-sig", newline="") as fh:
            writer = csv.DictWriter(
                fh,
                fieldnames=[
                    "cand_id", "sport", "staged_file", "title", "source_url",
                    "license", "author", "event_key", "action_score",
                    "pose_score", "equipment_score", "attire_score", "venue_score", "min_pillar_score",
                ],
                lineterminator="\n",
            )
            writer.writeheader()
            writer.writerows(manifest_rows)
        (out_dir / "candidates_manifest.json").write_text(
            json.dumps(manifest_rows, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        staged_summary[sport] = manifest_rows

    html_path = project_root / "datasets/_review/duyet_7_lop_yeu.html"
    legacy_html_path = project_root / "datasets/_review/duyet_4_lop_yeu.html"
    _render_review_html(audit_report, staged_summary, html_path)
    if legacy_html_path != html_path:
        shutil.copy2(str(html_path), str(legacy_html_path))
    return {"audit": audit_report, "staged": {k: len(v) for k, v in staged_summary.items()}, "html": str(html_path)}


# ---------------------------------------------------------------------------
# Human-Approved Merge
# ---------------------------------------------------------------------------


def _next_clean_name(target_dir: Path, start_idx: int) -> tuple[str, int]:
    idx = start_idx
    while True:
        candidate = f"w_clean_{idx:03d}.jpg"
        if not (target_dir / candidate).exists():
            return candidate, idx + 1
        idx += 1


def merge_approved_plan(
    plan_path: Path,
    *,
    dataset_root: Path | None = None,
    moi_tai_root: Path | None = None,
    loai_bo_root: Path | None = None,
    nguon_csv_path: Path | None = None,
    class_weights_path: Path | None = None,
) -> dict[str, Any]:
    """Quarantine approved removals and copy approved staged candidates into the dataset."""
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    if plan.get("approved_by_human") is not True:
        raise ValueError("Refusing to merge: plan must explicitly set approved_by_human=True after visual review.")

    ds_root = dataset_root or (PROJECT_ROOT / "datasets/sports-classification")
    mt_root = moi_tai_root or (PROJECT_ROOT / "datasets/_moi_tai")
    lb_root = loai_bo_root or (PROJECT_ROOT / "datasets/_loai_bo")
    src_csv = nguon_csv_path or (PROJECT_ROOT / "datasets/nguon_anh_them.csv")
    cw_path = class_weights_path or (PROJECT_ROOT / "datasets/class_weights.json")

    sports_csv = ds_root / "sports.csv"
    existing_rows: list[list[str]] = []
    class_ids: dict[str, int] = dict(DEFAULT_CLASS_IDS)
    if sports_csv.is_file():
        with sports_csv.open("r", encoding="utf-8-sig", newline="") as fh:
            reader = csv.reader(fh)
            header = next(reader, None)
            if header:
                for row in reader:
                    if len(row) >= 4:
                        class_ids[row[2]] = int(row[0])
                        existing_rows.append(row[:4])

    quarantine_records: list[dict[str, str]] = []
    removed_relpaths: set[str] = set()
    added_rows: list[list[str]] = []
    attribution_rows: list[dict[str, str]] = []

    for sport, spec in plan.get("classes", {}).items():
        if sport not in ALL_TARGET_CLASSES:
            raise ValueError(f"Refusing to modify non-weak class: {sport}")
        slug = SPORT_SLUGS[sport]
        cls_id = class_ids[sport]
        cand_dir = mt_root / f"{slug}_clean_v1"
        cand_meta_map: dict[str, dict[str, Any]] = {}
        cjson = cand_dir / "candidates_manifest.json"
        if cjson.is_file():
            for row in json.loads(cjson.read_text(encoding="utf-8")):
                cand_meta_map[row["staged_file"]] = row

        removed_by_split: Counter[str] = Counter()
        for rem in spec.get("removals", []):
            split = rem["split"]
            fname = rem["filename"]
            src_file = ds_root / split / sport / fname
            if not src_file.is_file():
                continue
            dest_dir = lb_root / f"{slug}_weak4" / split
            dest_dir.mkdir(parents=True, exist_ok=True)
            dest_file = dest_dir / fname
            shutil.move(str(src_file), str(dest_file))
            rel = f"{split}/{sport}/{fname}"
            removed_relpaths.add(rel)
            removed_by_split[split] += 1
            quarantine_records.append(
                {
                    "sport": sport,
                    "split": split,
                    "original_path": rel,
                    "quarantine_path": str(dest_file),
                }
            )

        # Assign approved additions to splits needing replenishment (valid/test first, then train).
        split_queue: list[str] = []
        for sp in ("valid", "test"):
            split_queue.extend([sp] * removed_by_split[sp])
        additions = spec.get("additions", [])
        next_idx = 1
        for i, add in enumerate(additions):
            target_split = split_queue[i] if i < len(split_queue) else str(add.get("split") or "train")
            staged_file = add["staged_file"]
            src_cand = cand_dir / staged_file
            if not src_cand.is_file():
                raise FileNotFoundError(f"Approved candidate missing: {src_cand}")
            target_dir = ds_root / target_split / sport
            target_dir.mkdir(parents=True, exist_ok=True)
            new_name, next_idx = _next_clean_name(target_dir, next_idx)
            shutil.copy2(str(src_cand), str(target_dir / new_name))
            rel = f"{target_split}/{sport}/{new_name}"
            added_rows.append([str(cls_id), rel, sport, target_split])
            cmeta = cand_meta_map.get(staged_file, {})
            attribution_rows.append(
                {
                    "file": rel,
                    "tieu_de": str(cmeta.get("title", "")),
                    "link": str(cmeta.get("source_url", "")),
                    "giay_phep": str(cmeta.get("license", "")),
                    "tac_gia": str(cmeta.get("author", "")),
                }
            )

    kept_rows = [row for row in existing_rows if row[1] not in removed_relpaths]
    all_rows = kept_rows + added_rows
    with sports_csv.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh, lineterminator="\n")
        writer.writerow(["class id", "filepaths", "labels", "data set"])
        writer.writerows(all_rows)

    if quarantine_records:
        lb_root.mkdir(parents=True, exist_ok=True)
        q_csv = lb_root / "manifest_chuyen_di_weak4.csv"
        write_header = not q_csv.is_file()
        with q_csv.open("a", encoding="utf-8-sig", newline="") as fh:
            writer = csv.DictWriter(
                fh, fieldnames=["sport", "split", "original_path", "quarantine_path"], lineterminator="\n"
            )
            if write_header:
                writer.writeheader()
            writer.writerows(quarantine_records)

    if attribution_rows:
        existing_attr: list[dict[str, str]] = []
        if src_csv.is_file():
            with src_csv.open("r", encoding="utf-8-sig", newline="") as fh:
                existing_attr = list(csv.DictReader(fh))
        with src_csv.open("w", encoding="utf-8-sig", newline="") as fh:
            writer = csv.DictWriter(
                fh, fieldnames=["file", "tieu_de", "link", "giay_phep", "tac_gia"], lineterminator="\n"
            )
            writer.writeheader()
            writer.writerows(existing_attr + attribution_rows)

    # Update class_weights.json for all classes present in train split.
    train_counts: Counter[str] = Counter()
    train_root = ds_root / "train"
    if train_root.is_dir():
        for cls_dir in sorted(train_root.iterdir()):
            if cls_dir.is_dir():
                train_counts[cls_dir.name] = sum(
                    1 for f in cls_dir.iterdir() if f.is_file() and f.suffix.lower() in IMAGE_EXTS
                )
    if train_counts:
        weights = {cls: round(300.0 / max(1, cnt), 6) for cls, cnt in sorted(train_counts.items())}
        cw_path.write_text(json.dumps(weights, indent=2, ensure_ascii=False), encoding="utf-8")

    return {
        "quarantined": len(quarantine_records),
        "added": len(added_rows),
        "total_csv_rows": len(all_rows),
    }


def _image_shot_quality(image: Image.Image) -> float:
    """Compute a pure-NumPy quality score preferring sharper, larger, colorful images."""
    rgb = ImageOps.exif_transpose(image).convert("RGB")
    w, h = rgb.size
    gray = np.asarray(rgb.convert("L"), dtype=np.float32)
    if min(gray.shape) >= 4:
        lap = (
            gray[2:, 1:-1]
            + gray[:-2, 1:-1]
            + gray[1:-1, 2:]
            + gray[1:-1, :-2]
            - 4.0 * gray[1:-1, 1:-1]
        )
        sharpness = float(np.var(lap))
    else:
        sharpness = 0.0
    arr = np.asarray(rgb, dtype=np.float32)
    chroma = float(np.mean(np.max(arr, axis=2) - np.min(arr, axis=2)))
    return sharpness + 0.001 * float(w * h) + 2.0 * chroma


def _extract_dup_descriptor(path: Path) -> tuple[Path, int, int, float, Any, Any]:
    """Load an image once and return perceptual hashes, sharpness score, and ORB descriptors."""
    with Image.open(path) as src:
        rgb = ImageOps.exif_transpose(src).convert("RGB")
        dh = compute_dhash(rgb)
        dhm = compute_dhash(ImageOps.mirror(rgb))
        qual = _image_shot_quality(rgb)
        pts = None
        des = None
        if cv2 is not None:
            arr = np.asarray(rgb.convert("L").resize((224, 224), Image.Resampling.BILINEAR), dtype=np.uint8)
            orb = cv2.ORB_create(nfeatures=400)
            kp, kp_des = orb.detectAndCompute(arr, None)
            if kp_des is not None and len(kp) >= 8:
                pts = np.float32([k.pt for k in kp])
                des = kp_des
    return path, dh, dhm, qual, pts, des


def _orb_inliers_precomputed(pts1: Any, des1: Any, pts2: Any, des2: Any, *, min_needed: int) -> int:
    if cv2 is None or des1 is None or des2 is None or len(des1) < min_needed or len(des2) < min_needed:
        return 0
    dist, nidx = cv2.batchDistance(des1, des2, cv2.CV_32S, normType=cv2.NORM_HAMMING, K=2)
    if dist.ndim < 2 or dist.shape[1] < 2:
        return 0
    good_mask = dist[:, 0] < 0.75 * dist[:, 1]
    if int(np.sum(good_mask)) < min_needed:
        return 0
    q_idx = np.flatnonzero(good_mask)
    t_idx = nidx[q_idx, 0]
    src_pts = pts1[q_idx].reshape(-1, 1, 2)
    dst_pts = pts2[t_idx].reshape(-1, 1, 2)
    _, mask = cv2.findHomography(src_pts, dst_pts, cv2.RANSAC, 5.0)
    return int(mask.sum()) if mask is not None else 0


def _process_sport_dup(args: tuple[str, str, str, str, int, int, int, int, bool]) -> dict[str, Any]:
    (
        sport,
        ds_root_str,
        ex_root_str,
        _unused,
        cross_dhash_thresh,
        cross_orb_thresh,
        train_dhash_thresh,
        train_orb_thresh,
        single_thread_cv,
    ) = args
    if cv2 is not None and single_thread_cv:
        cv2.setNumThreads(1)
    ds_root = Path(ds_root_str)
    ex_root = Path(ex_root_str)

    tr_paths = sorted(
        p for p in (ds_root / "train" / sport).iterdir() if p.is_file() and p.suffix.lower() in IMAGE_EXTS
    ) if (ds_root / "train" / sport).is_dir() else []

    ho_paths: list[tuple[str, Path]] = []
    for split in ("valid", "test"):
        sp_dir = ds_root / split / sport
        if sp_dir.is_dir():
            for p in sorted(sp_dir.iterdir()):
                if p.is_file() and p.suffix.lower() in IMAGE_EXTS:
                    ho_paths.append((split, p))
    ex_dir = ex_root / sport
    if ex_dir.is_dir():
        for p in sorted(ex_dir.iterdir()):
            if p.is_file() and p.suffix.lower() in IMAGE_EXTS:
                ho_paths.append(("anh-ngoai", p))

    tr_descs = [_extract_dup_descriptor(p) for p in tr_paths]
    ho_descs = [(split, *_extract_dup_descriptor(p)) for split, p in ho_paths]

    cross_drops: list[tuple[Path, str]] = []
    cross_drop_paths: set[Path] = set()
    for p1, dh1, dhm1, _q1, pts1, des1 in tr_descs:
        hit_reason: str | None = None
        for h_split, hp, hdh, hdhm, _hq, hpts, hdes in ho_descs:
            dist = min_pair_dhash_distance(dh1, dhm1, hdh, hdhm)
            if dist <= cross_dhash_thresh:
                hit_reason = f"cross_dhash({dist})->{h_split}/{hp.name}"
                break
            inl = _orb_inliers_precomputed(pts1, des1, hpts, hdes, min_needed=cross_orb_thresh)
            if inl >= cross_orb_thresh:
                hit_reason = f"cross_orb({inl})->{h_split}/{hp.name}"
                break
        if hit_reason is not None:
            cross_drops.append((p1, hit_reason))
            cross_drop_paths.add(p1)

    vt_warnings: list[str] = []
    val_only = [it for it in ho_descs if it[0] == "valid"]
    non_val = [it for it in ho_descs if it[0] in ("test", "anh-ngoai")]
    for _vs, vp, vdh, vdhm, _vq, vpts, vdes in val_only:
        for ts, tp, tdh, tdhm, _tq, tpts, tdes in non_val:
            dist = min_pair_dhash_distance(vdh, vdhm, tdh, tdhm)
            if dist <= cross_dhash_thresh:
                vt_warnings.append(f"valid/{vp.name}<->{ts}/{tp.name}(dhash={dist})")
            else:
                inl = _orb_inliers_precomputed(vpts, vdes, tpts, tdes, min_needed=cross_orb_thresh)
                if inl >= cross_orb_thresh:
                    vt_warnings.append(f"valid/{vp.name}<->{ts}/{tp.name}(orb={inl})")

    kept_tr = [it for it in tr_descs if it[0] not in cross_drop_paths]
    n = len(kept_tr)
    adj: list[list[int]] = [[] for _ in range(n)]
    for i in range(n):
        _, dh1, dhm1, _, pts1, des1 = kept_tr[i]
        for j in range(i + 1, n):
            _, dh2, dhm2, _, pts2, des2 = kept_tr[j]
            dist = min_pair_dhash_distance(dh1, dhm1, dh2, dhm2)
            is_dup = dist <= train_dhash_thresh
            if not is_dup:
                inl = _orb_inliers_precomputed(pts1, des1, pts2, des2, min_needed=train_orb_thresh)
                is_dup = inl >= train_orb_thresh
            if is_dup:
                adj[i].append(j)
                adj[j].append(i)

    train_drops: list[tuple[Path, str]] = []
    for comp in _connected_components(n, adj):
        if len(comp) < 2:
            continue
        best_idx = max(comp, key=lambda idx: (kept_tr[idx][3], kept_tr[idx][0].name))
        best_name = kept_tr[best_idx][0].name
        for idx in comp:
            if idx != best_idx:
                train_drops.append((kept_tr[idx][0], f"intra_train_dup(best={best_name})"))

    return {
        "sport": sport,
        "cross_drops": cross_drops,
        "train_drops": train_drops,
        "vt_warnings": vt_warnings,
    }


def purify_duplicates_all_classes(
    *,
    dataset_root: Path | None = None,
    ext_root: Path | None = None,
    loai_bo_root: Path | None = None,
    classes: Sequence[str] | None = None,
    cross_dhash_thresh: int = 10,
    cross_orb_thresh: int = 20,
    train_dhash_thresh: int = 8,
    train_orb_thresh: int = 30,
    max_workers: int = 8,
    dry_run: bool = False,
) -> dict[str, Any]:
    """Detect and quarantine cross-split leaks and intra-train duplicates across all classes."""
    ds_root = dataset_root or (PROJECT_ROOT / "datasets/sports-classification")
    ex_root = ext_root or (PROJECT_ROOT / "datasets/anh-ngoai")
    lb_root = loai_bo_root or (PROJECT_ROOT / "datasets/_loai_bo")

    if classes is None:
        train_dir = ds_root / "train"
        class_list = sorted(p.name for p in train_dir.iterdir() if p.is_dir()) if train_dir.is_dir() else []
    else:
        class_list = list(classes)

    def _quarantine_dir(sport: str) -> Path:
        if sport in SPORT_SLUGS:
            return lb_root / f"{SPORT_SLUGS[sport]}_weak4" / "train"
        slug = re.sub(r"[^a-z0-9]+", "_", sport.lower()).strip("_")
        return lb_root / f"{slug}_dedup" / "train"

    use_mp = max_workers > 1 and len(class_list) > 1
    task_args = [
        (
            sp,
            str(ds_root),
            str(ex_root),
            "",
            cross_dhash_thresh,
            cross_orb_thresh,
            train_dhash_thresh,
            train_orb_thresh,
            use_mp,
        )
        for sp in class_list
    ]
    if use_mp:
        results_by_sport: dict[str, dict[str, Any]] = {}
        with concurrent.futures.ProcessPoolExecutor(max_workers=min(max_workers, len(class_list))) as ex:
            futs = {ex.submit(_process_sport_dup, t): t[0] for t in task_args}
            for fut in concurrent.futures.as_completed(futs):
                r = fut.result()
                results_by_sport[r["sport"]] = r
                print(
                    f"[SCAN] {r['sport']:21s}: cross={len(r['cross_drops']):2d}, train={len(r['train_drops']):2d}",
                    flush=True,
                )
        results = [results_by_sport[sp] for sp in class_list]
    else:
        results = [_process_sport_dup(t) for t in task_args]

    q_records: list[dict[str, str]] = []
    per_sport: dict[str, Any] = {}
    for res in results:
        sport = res["sport"]
        all_drops = res["cross_drops"] + res["train_drops"]
        dest_dir = _quarantine_dir(sport)
        if all_drops and not dry_run:
            dest_dir.mkdir(parents=True, exist_ok=True)
        for src_p, reason in all_drops:
            dest_p = dest_dir / src_p.name
            if not dry_run and src_p.is_file():
                if dest_p.exists():
                    dest_p = dest_dir / f"dup_{src_p.name}"
                shutil.move(str(src_p), str(dest_p))
            q_records.append(
                {
                    "sport": sport,
                    "split": "train",
                    "original_path": f"train/{sport}/{src_p.name}",
                    "quarantine_path": str(dest_p),
                }
            )
        per_sport[sport] = {
            "cross_removed": len(res["cross_drops"]),
            "intra_train_removed": len(res["train_drops"]),
            "vt_warnings": res["vt_warnings"],
            "examples": [f"{p.name}:{r}" for p, r in all_drops[:5]],
        }

    if q_records and not dry_run:
        lb_root.mkdir(parents=True, exist_ok=True)
        q_csv = lb_root / "manifest_chuyen_di_weak4.csv"
        write_hdr = not q_csv.is_file()
        with q_csv.open("a", encoding="utf-8-sig", newline="") as fh:
            writer = csv.DictWriter(
                fh, fieldnames=["sport", "split", "original_path", "quarantine_path"], lineterminator="\n"
            )
            if write_hdr:
                writer.writeheader()
            writer.writerows(q_records)

    return {
        "total_cross_removed": sum(v["cross_removed"] for v in per_sport.values()),
        "total_intra_train_removed": sum(v["intra_train_removed"] for v in per_sport.values()),
        "total_removed": len(q_records),
        "per_sport": per_sport,
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Audit and stage clean replacements for 7 target SportSnap classes.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("audit", help="Audit train/valid/test of the 7 weak/near-weak classes without modifying datasets.")
    p_stage = sub.add_parser("stage", help="Stage clean Wikimedia Commons candidates into _moi_tai/ and build HTML review.")
    p_stage.add_argument("--classes", nargs="+", choices=list(ALL_TARGET_CLASSES), default=list(ALL_TARGET_CLASSES))
    p_stage.add_argument("--target", type=int, default=None, help="Optional per-sport total staged candidate count.")
    p_merge = sub.add_parser("merge", help="Apply human-approved JSON plan after visual review.")
    p_merge.add_argument("--plan", required=True, type=Path, help="Path to approved_weak7_plan.json")
    p_dup = sub.add_parser("purify-dups", help="Detect and quarantine cross-split leaks and intra-train duplicates across all classes.")
    p_dup.add_argument("--dry-run", action="store_true", help="Report duplicates without moving files.")
    args = parser.parse_args(argv)

    if args.cmd == "audit":
        res = run_audit()
        for sp, info in res["classes"].items():
            print(f"[AUDIT] {sp:18s}: flagged={info['total_flagged']} {info['flagged_counts']}")
    elif args.cmd == "stage":
        res = run_stage(classes=args.classes, target_per_sport=args.target)
        print("[STAGE] Staged counts:", res["staged"])
        print("[STAGE] Review HTML  :", res["html"])
    elif args.cmd == "merge":
        res = merge_approved_plan(args.plan)
        print("[MERGE]", json.dumps(res, ensure_ascii=False))
    elif args.cmd == "purify-dups":
        res = purify_duplicates_all_classes(dry_run=args.dry_run)
        print(
            json.dumps(
                {
                    "total_cross_removed": res["total_cross_removed"],
                    "total_intra_train_removed": res["total_intra_train_removed"],
                    "total_removed": res["total_removed"],
                },
                ensure_ascii=False,
            )
        )
        for sp, info in sorted(res["per_sport"].items()):
            if info["cross_removed"] or info["intra_train_removed"] or info["vt_warnings"]:
                print(
                    f"[DEDUP] {sp:21s}: cross={info['cross_removed']} train={info['intra_train_removed']} "
                    f"vt_warn={info['vt_warnings']} ex={info['examples']}"
                )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
