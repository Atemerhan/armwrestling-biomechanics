// Smart elbow-pad table | concept assembly | dimensions in mm
// Set explode to 1 for the load path: foam, floating plate, 4 cells, fixed base.
// Recesses leave a shelf in the tabletop. Fasteners, wiring, overload stops and strength sizing are outside this model.
explode = 0;
$fn = 48;

// leg
color([0.392,0.475,0.522]) 
translate([-397,-266,0]) rotate([0,0,0]) translate([-24,-24,0]) cube([48,48,981]);
// foot
color([0.204,0.282,0.329]) 
translate([-397,-266,0]) rotate([0,0,0]) translate([-35,-35,0]) cube([70,70,12]);
// leg
color([0.392,0.475,0.522]) 
translate([-397,266,0]) rotate([0,0,0]) translate([-24,-24,0]) cube([48,48,981]);
// foot
color([0.204,0.282,0.329]) 
translate([-397,266,0]) rotate([0,0,0]) translate([-35,-35,0]) cube([70,70,12]);
// leg
color([0.392,0.475,0.522]) 
translate([397,-266,0]) rotate([0,0,0]) translate([-24,-24,0]) cube([48,48,981]);
// foot
color([0.204,0.282,0.329]) 
translate([397,-266,0]) rotate([0,0,0]) translate([-35,-35,0]) cube([70,70,12]);
// leg
color([0.392,0.475,0.522]) 
translate([397,266,0]) rotate([0,0,0]) translate([-24,-24,0]) cube([48,48,981]);
// foot
color([0.204,0.282,0.329]) 
translate([397,266,0]) rotate([0,0,0]) translate([-35,-35,0]) cube([70,70,12]);
// rail
color([0.392,0.475,0.522]) 
translate([0,-266,928]) rotate([0,0,0]) translate([-397,-17,0]) cube([794,34,53]);
// rail
color([0.392,0.475,0.522]) 
translate([0,-266,178]) rotate([0,0,0]) translate([-397,-14,0]) cube([794,28,32]);
// rail
color([0.392,0.475,0.522]) 
translate([0,266,928]) rotate([0,0,0]) translate([-397,-17,0]) cube([794,34,53]);
// rail
color([0.392,0.475,0.522]) 
translate([0,266,178]) rotate([0,0,0]) translate([-397,-14,0]) cube([794,28,32]);
// rail
color([0.392,0.475,0.522]) 
translate([-397,0,928]) rotate([0,0,0]) translate([-17,-266,0]) cube([34,532,53]);
// rail
color([0.392,0.475,0.522]) 
translate([-397,0,178]) rotate([0,0,0]) translate([-14,-266,0]) cube([28,532,32]);
// rail
color([0.392,0.475,0.522]) 
translate([397,0,928]) rotate([0,0,0]) translate([-17,-266,0]) cube([34,532,53]);
// rail
color([0.392,0.475,0.522]) 
translate([397,0,178]) rotate([0,0,0]) translate([-14,-266,0]) cube([28,532,32]);
// deck
color([0.161,0.239,0.286]) difference() {
translate([0,0,981]) rotate([0,0,0]) translate([-457,-330,0]) cube([914,660,35]);
translate([-47.5,-282,990]) cube([184,184,27]);
translate([-136.5,98,990]) cube([184,184,27]);
}
// centre line
color([0.702,0.773,0.784]) 
translate([0,0,1016]) rotate([0,0,0]) translate([-424,-1.5,0]) cube([848,3,0.6]);
// grip
color([0.678,0.725,0.741]) 
translate([-431.6,0,1016]) rotate([0,0,0]) cylinder(h=152,r=12.5);
// pin pad
color([0.255,0.333,0.396]) 
translate([-281,-107,1016]) rotate([0,0,-32]) translate([-30,-127,0]) cube([60,254,102]);
// grip
color([0.678,0.725,0.741]) 
translate([431.6,0,1016]) rotate([0,0,0]) cylinder(h=152,r=12.5);
// pin pad
color([0.255,0.333,0.396]) 
translate([281,107,1016]) rotate([0,0,-32]) translate([-30,-127,0]) cube([60,254,102]);
// fixed base A
color([0.392,0.475,0.522]) 
translate([44.5,-190,990]) rotate([0,0,0]) translate([-91,-91,0]) cube([182,182,4]);
// load cell A
color([0.925,0.718,0.329]) 
translate([-33.5,-268,994 + 38*explode]) rotate([0,0,0]) cylinder(h=18,r=8);
// load cell A
color([0.925,0.718,0.329]) 
translate([122.5,-268,994 + 38*explode]) rotate([0,0,0]) cylinder(h=18,r=8);
// load cell A
color([0.925,0.718,0.329]) 
translate([122.5,-112,994 + 38*explode]) rotate([0,0,0]) cylinder(h=18,r=8);
// load cell A
color([0.925,0.718,0.329]) 
translate([-33.5,-112,994 + 38*explode]) rotate([0,0,0]) cylinder(h=18,r=8);
// floating plate A
color([0.655,0.733,0.745]) 
translate([44.5,-190,1012 + 80*explode]) rotate([0,0,0]) translate([-89,-89,0]) cube([178,178,4]);
// elbow pad A
color([0.133,0.737,0.694]) 
translate([44.5,-190,1016 + 150*explode]) rotate([0,0,0]) translate([-89,-89,0]) cube([178,178,51]);
// fixed base B
color([0.392,0.475,0.522]) 
translate([-44.5,190,990]) rotate([0,0,0]) translate([-91,-91,0]) cube([182,182,4]);
// load cell B
color([0.925,0.718,0.329]) 
translate([-122.5,112,994 + 38*explode]) rotate([0,0,0]) cylinder(h=18,r=8);
// load cell B
color([0.925,0.718,0.329]) 
translate([33.5,112,994 + 38*explode]) rotate([0,0,0]) cylinder(h=18,r=8);
// load cell B
color([0.925,0.718,0.329]) 
translate([33.5,268,994 + 38*explode]) rotate([0,0,0]) cylinder(h=18,r=8);
// load cell B
color([0.925,0.718,0.329]) 
translate([-122.5,268,994 + 38*explode]) rotate([0,0,0]) cylinder(h=18,r=8);
// floating plate B
color([0.655,0.733,0.745]) 
translate([-44.5,190,1012 + 80*explode]) rotate([0,0,0]) translate([-89,-89,0]) cube([178,178,4]);
// elbow pad B
color([0.898,0.494,0.310]) 
translate([-44.5,190,1016 + 150*explode]) rotate([0,0,0]) translate([-89,-89,0]) cube([178,178,51]);
