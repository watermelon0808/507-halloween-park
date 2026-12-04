const base = '/public/launch-001-a/media/';
export const photo = name => base + name + '.webp';

// Set local file URLs only after the actual film and its poster are ready.
export const films = {
  background: { webm: '', mp4: '', poster: photo('hero') },
  trailer: {
    webm: base + 'twilight-park-507-trailer.webm',
    mp4: base + 'twilight-park-507-trailer.mp4',
    poster: photo('twilight-park-507-trailer')
  }
};

export const scenes = [
  { key: 'gate', name: '月蚀双塔门楼', en: 'The Eclipse Gate', text: '先找双塔之间的那弯月亮。穿过它下方的石拱，园里的第一条街就出现在眼前。' },
  { key: 'plaza', name: '入口广场', en: 'Arrival Square', text: '沿花坛走半圈，在门楼下等朋友。白天看得清石阶，入夜以后，灯光会勾出另一条边线。' },
  { key: 'street', name: '暮光大街', en: 'Twilight Avenue', text: '顺着檐下的灯串一直走。两排屋顶渐渐让开，湖对岸的摩天轮就露出来了。' },
  { key: 'shops', name: '魔法商业街', en: 'The Market Quarter', text: '沿街进店找店员聊聊，也可以回到广场东侧的月影换装室，换个模样再出发。' },
  { key: 'lake', name: '月蚀湖与栈道', en: 'Eclipse Lake', text: '木栈道沿着水岸绕行。挑一段喜欢的栏杆，看看对岸的轮盘，再等一场湖上烟花。' },
  { key: 'sky', name: '空岛与云端', en: 'The Floating Isles', text: '骑扫帚升过屋脊，沿天际线寻找被锁链连接的空岛。从这里俯瞰，主街一路通向湖岸。' },
  { key: 'rides', name: '游乐设施区', en: 'The Fairground', text: '五座可乘设施各有自己的候乘口。高地另设八处观景设施，可以沿步道走近欣赏。' },
  { key: 'night', name: '万圣夜游', en: 'After Dark', text: '夜色沉下来，南瓜灯、门窗与灯串依次进入视野。和同伴约在亮起来的门楼下见面。' }
];

export const play = [
  { key: 'flight', name: '扫帚飞行', en: 'Broom Flight', text: '从广场起飞，贴着屋脊转个弯，再越过街道和湖面。空中的乐园有另一种尺度。' },
  { key: 'rides', name: '同乘游乐设施', en: 'Take a Ride', text: '找到售票员，和朋友登上同一班摩天轮、木马、海盗船、过山车或跳楼机。' },
  { key: 'arena', name: '湖前擂台', en: 'The Arena', text: '到湖前广场找中央 BOSS，在擂台旁的牌桌发起对局。' },
  { key: 'magic', name: '元素魔法', en: 'Elemental Magic', text: '等到万圣夜，试着让火球从手心飞出去。水流、雷电、寒冰和暗影也各有自己的施法动作。' },
  { key: 'fishing', name: '湖畔垂钓', en: 'Lakeside Fishing', text: '走近水面，抛出钓线。等浮漂有了动静，及时收竿，看看能不能钓起一条月鳞鱼。' },
  { key: 'show', name: '夜间表演', en: 'The Night Show', text: '夜游时和伙伴到湖边集合。房主可以点亮湖上烟花，也可以在暮光大街开启巡游。' },
  { key: 'together', name: '结伴探索', en: 'Explore Together', text: '用同一个房间号相约入园，在花坛旁碰面。去店里拜访接待员，或在湖边找一处安静的地方。' }
];

export const team = [
  {name: '邓浩南', character: '日间游客（男）', role: '项目制作人', work: '', bio: '', portrait: ''},
  {name: '王翰芝', character: '黄衣探险家', role: '', work: '', bio: '', portrait: ''},
  {name: '何茜茜', character: 'Walk', role: '', work: '', bio: '', portrait: ''},
  {name: '陈佳宏', character: '长袍法师', role: '', work: '', bio: '', portrait: ''},
  {name: '贺小波', character: '佐罗定稿全套', role: '', work: '', bio: '', portrait: ''},
  {name: '李婉嘉', character: 'Nana', role: '', work: '', bio: '', portrait: ''},
  {name: '张益宁', character: '小精灵', role: '', work: '', bio: '', portrait: ''}
];

export const mediaItems = [
  scenes.find(scene => scene.key === 'lake'),
  {key:'coaster', name:'过山车轨道'},
  scenes.find(scene => scene.key === 'street'),
  scenes.find(scene => scene.key === 'gate'),
  {key:'day', name:'日间园区全景'},
  scenes.find(scene => scene.key === 'rides')
];
