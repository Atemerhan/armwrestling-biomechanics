"""BodyParts3D 4.0 right-side element IDs, mapped with the official IS-A table."""
from dataclasses import dataclass


@dataclass(frozen=True)
class Structure:
    group: str
    label: str
    segment: str
    layer: str
    budget: int
    elements: tuple


def item(group, label, segment, layer, budget, *ids):
    return Structure(group, label, segment, layer, budget, tuple("FJ" + i for i in ids))


def structures():
    yield item("humerus", "肱骨", "upper", "bones", 240, "3368")
    yield item("radius", "桡骨", "fore", "bones", 132, "3349")
    yield item("ulna", "尺骨", "fore", "bones", 132, "3391")
    yield item("clavicle", "锁骨", "torso", "bones", 100, "3362")
    yield item("scapula", "肩胛骨", "torso", "bones", 140, "3384")
    yield item("carpals", "腕骨", "palm", "bones", 28, "3383","3374","3390","3382","3388","3389","3361","3367")
    digits = [
        ("thumb","拇","3350","3327",None,"3198"),
        ("index","食","3352","3322","3303","3193"),
        ("middle","中","3354","3325","3306","3196"),
        ("ring","环","3356","3326","3292","3197"),
        ("pinky","小","3358","3323","3304","3194"),
    ]
    for digit, label, met, prox, mid, distal in digits:
        yield item(digit+"Meta", label+"指掌骨", "palm", "bones", 34, met)
        yield item(digit+"Prox", label+"指近节指骨", digit+"Prox", "bones", 26, prox)
        if mid:
            yield item(digit+"Mid", label+"指中节指骨", digit+"Mid","bones",24,mid)
        yield item(digit+"Dist", label+"指远节指骨", digit+"Dist","bones",24,distal)
    yield item("biceps","肱二头肌","upper","muscles",120,"1512","1478")
    yield item("triceps","肱三头肌","upper","muscles",90,"1480","1477","1479")
    yield item("brachialis","肱肌","upper","deep",120,"1486")
    yield item("brachioradialis","肱桡肌","fore","muscles",138,"1487")
    yield item("pronatorTeres","旋前圆肌","fore","muscles",96,"1474","1516")
    yield item("pronatorQuadratus","旋前方肌","fore","deep",88,"1503")
    yield item("supinator","旋后肌","fore","deep",90,"1505")
    yield item("wristFlexors","腕屈肌群","fore","muscles",64,"1496","1473","1518")
    yield item("wristExtensors","腕伸肌群","fore","muscles",72,"1490","1489")
    yield item("fingerFlexors","指浅屈肌","fore","muscles",86,"1475","1499")
    yield item("fingerFlexors","指深屈肌","fore","deep",105,"1497")
    yield item("deltoid","三角肌","upper","muscles",68,"1468","1467","1513")
    yield item("pectoralis","胸大肌","torso","muscles",70,"1447","1446","1464")
    yield item("subscapularis","肩胛下肌","torso","deep",84,"1504")
    yield item("teresMajor","大圆肌","torso","muscles",84,"1507")
    yield item("serratus","前锯肌","torso","muscles",110,"1459")
    yield item("trapezius","斜方肌","torso","muscles",75,"1520","1554","1521")
