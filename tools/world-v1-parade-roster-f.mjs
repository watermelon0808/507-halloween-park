// User-requested fan cast. No generic bedsheet spirit counts toward 100.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),out=path.join(root,'assets/production/world-v1/parade-cast-f');
const R=[];
function row(id,name,source,region,form,height,features,opts={}){R.push({id,name,source,region,locomotion:opts.locomotion??'land',form,height,features:features.split('；'),...opts});}
row('noface','无脸男','千与千寻','anime','reuse',2.3,'白色纵长陶面；紫色面纹；垂坠黑袍',{reuseAssetId:'npc-noface',reuseLayout:'assets/production/world-v1/named-npcs/noface/layout.json'});
row('yubaba','汤婆婆','千与千寻','ghost','hag',1.55,'巨大鹰钩鼻；盘起银发；蓝色长裙；宝石戒指',{garment:'dress',hair:'bun',palette:['navy','blue','ivory','skin','silver','gold','gem']});
row('zeniba','钱婆婆','千与千寻','forest','hag',1.55,'慈祥高鼻；银发髻；深蓝家常裙；圆眼镜和针线篮',{garment:'dress',hair:'bun',prop:'basket',glasses:true,palette:['navy','blue','ivory','skin','silver','gold','green']});
row('haku','白龙','千与千寻','sky','dragon',2.4,'细长白龙身；蓝绿色鬃毛；额角与纤须；四足游空',{locomotion:'air',palette:['ivory','teal','white','ivory','teal','gold','teal']});
row('kamaji','锅炉爷爷','千与千寻','earth','spider-human',1.8,'六条细长手臂；黑圆墨镜；秃顶长须；靛蓝工作服',{garment:'tunic',hair:'bald',glasses:true,beard:'moustache',palette:['navy','blue','brown','skin','black','gold','red']});
row('lin','小玲','千与千寻','ghost','human',1.8,'高挑少女；粉红工作短衫和长短裤；深色长马尾；深蓝围裙',{garment:'workclothes',hair:'pony',palette:['pink','pink','navy','skin','brown','gold','ivory']});
row('boh','坊宝宝','千与千寻','forest','baby',1.5,'圆胖婴童；红色肚兜；绣金字样；圆手脚',{garment:'bib',hair:'bald',palette:['red','red','ivory','skin','black','gold','pink']});
row('chihiro','千寻','千与千寻','ghost','child',1.35,'白色绿条纹上衣；红短裤；棕色马尾；黄鞋',{garment:'tshirt',hair:'pony',palette:['white','green','red','skin','brown','gold','yellow']});
row('oshira','萝卜神','千与千寻','ocean','radish',2.15,'高大白萝卜体；宽红碗帽；小圆眼；短粗双臂',{garment:'none',palette:['ivory','white','red','ivory','white','gold','pink']});
row('river-spirit','河神','千与千寻','ocean','river-mask',2.0,'古木色皱纹笑面；长白水灵身躯；白眉与白鬃；多对纤细手臂',{locomotion:'water',garment:'none',hair:'white-mane',palette:['ivory','white','tan','brown','ivory','gold','aqua']});
row('totoro','龙猫','龙猫','forest','totoro',2.15,'宽大灰色梨形身体；米色肚皮和灰箭纹；长尖耳；绿叶顶帽',{palette:['grey','ivory','grey','ivory','grey','gold','green']});
row('catbus','猫巴士','龙猫','forest','catbus',2.8,'长条多足猫体；发光车窗；猫头与长尾；屋顶目的地牌',{palette:['brown','tan','ivory','tan','brown','gold','yellow']});
row('kodama','木灵','幽灵公主','forest','kodama',.85,'细长四肢；不对称三个面洞；白色小身；歪头摇摆',{palette:['ivory','white','ivory','ivory','white','gold','green']});
row('forest-spirit','山兽神','幽灵公主','forest','deer-spirit',2.5,'多叉树冠鹿角；红褐鹿身；人面金色花纹；纤长四腿',{palette:['brown','tan','gold','tan','wine','gold','green']});
row('ashitaka','阿席达卡','幽灵公主','forest','human',1.78,'蓝色猎装；红棕头巾；弓袋；护臂与长靴',{garment:'tunic',hair:'short',prop:'bow',palette:['blue','navy','brown','skin','black','gold','red']});
row('san','珊','幽灵公主','forest','human',1.65,'白色狼皮肩披；红色陶面具挂额；蓝裙；脸部红色图案',{garment:'dress',hair:'short',prop:'wolfmask',palette:['navy','ivory','blue','skin','brown','gold','red']});
row('yakul','亚克鲁','幽灵公主','forest','antelope',1.55,'红棕羚羊；向后弯长角；骑行鞍与蓝毯；白色腹部',{palette:['brown','ivory','blue','tan','brown','gold','red']});
row('jiji','吉吉','魔女宅急便','sky','cat',.6,'黑色细长猫；高三角耳；大白眼；长弯尾',{palette:['black','black','ivory','black','black','gold','pink']});
row('kiki','琪琪','魔女宅急便','sky','human',1.5,'黑色宽裙；巨大红蝴蝶结；深棕短发；扫帚',{garment:'dress',hair:'bob',prop:'broom',bow:true,palette:['navy','black','red','skin','brown','gold','brown']});
row('howl','哈尔','哈尔的移动城堡','academy','human',1.88,'金发青年；粉蓝菱形长披风；白衬衫；金色吊坠',{garment:'cape',hair:'bob',palette:['white','pink','blue','skin','blonde','gold','gem']});
row('calcifer','卡西法','哈尔的移动城堡','earth','fire',1.05,'橙金火焰轮廓；圆眼和小嘴；分叉火舌；木柴基座',{palette:['orange','yellow','red','orange','brown','gold','ivory']});
row('turnip-head','稻草人芜菁头','哈尔的移动城堡','ghost','scarecrow',2.25,'白色芜菁头；黑礼帽；紫色燕尾服；横枝双臂与细木杆',{garment:'tailcoat',hair:'bald',prop:'tophat',palette:['purple','navy','ivory','ivory','black','gold','wine']});
row('sophie','苏菲','哈尔的移动城堡','academy','human',1.52,'银色长辫；蓝灰长裙；小草帽；温和弯背',{garment:'dress',hair:'braid',prop:'strawhat',palette:['blue','grey','ivory','skin','silver','gold','tan']});
row('totoro-small','小龙猫','龙猫','forest','small-totoro',.55,'白色短胖身体；两只长耳；无肚皮箭纹；短尾',{palette:['white','ivory','white','ivory','white','gold','green']});

row('nyanko','猫咪老师','夏目友人帐','forest','reuse',.8,'三花招财猫体；红色项圈铃铛；短尾与圆爪',{reuseAssetId:'npc-nyanko',reuseLayout:'assets/production/world-v1/named-npcs/nyanko/layout.json'});
row('natsume','夏目贵志','夏目友人帐','forest','human',1.67,'浅棕短发；白衬衫与黑裤；手持友人帐；学生挎包',{garment:'shirt',hair:'short',prop:'book',palette:['white','ivory','navy','skin','tan','gold','brown']});
row('hiiragi','柊','夏目友人帐','ghost','human',1.75,'白色独角面具；黑长发；浅色浴衣；垂坠深色腰带',{garment:'kimono',hair:'long',prop:'hornmask',palette:['ivory','white','navy','skin','black','gold','red']});
row('misuzu','三筱','夏目友人帐','forest','horse-mask',2.65,'高大马首妖；白布缠首；长角；白色长袍与赤纹',{garment:'robe',hair:'long',palette:['ivory','white','red','ivory','black','gold','red']});
row('natori','名取周一','夏目友人帐','anime','human',1.8,'浅金短发；白西装；额部妖纹；折扇',{garment:'suit',hair:'short',prop:'fan',palette:['white','ivory','tan','skin','blonde','gold','red']});

row('hagrid','海格','哈利·波特','academy','reuse',2.85,'高大宽肩；棕色厚长外套；浓密长卷发与胡须',{reuseAssetId:'npc-hagrid',reuseLayout:'assets/production/world-v1/named-npcs/hagrid/layout.json'});
row('harry','哈利·波特','哈利·波特','academy','human',1.62,'圆框眼镜；黑色乱发；额头闪电印；红金领带和学院袍',{garment:'schoolrobe',hair:'messy',prop:'wand',glasses:true,palette:['black','navy','wine','skin','black','gold','red']});
row('hermione','赫敏·格兰杰','哈利·波特','academy','human',1.58,'蓬松棕色卷发；学院长袍；灰百褶裙；魔法书',{garment:'schoolrobe',hair:'curly',prop:'book',palette:['black','grey','wine','skin','brown','gold','red']});
row('ron','罗恩·韦斯莱','哈利·波特','academy','human',1.75,'红棕短发与雀斑；学院长袍；灰色针织衣；魔杖',{garment:'schoolrobe',hair:'short',prop:'wand',palette:['black','grey','wine','skin','ginger','gold','red']});
row('dumbledore','阿不思·邓布利多','哈利·波特','academy','human',1.9,'银白长须；半月眼镜；紫蓝长袍与软帽；细魔杖',{garment:'robe',hair:'long',beard:'long',glasses:true,prop:'wizardhat',palette:['purple','blue','silver','skin','silver','gold','gem']});
row('mcgonagall','米勒娃·麦格','哈利·波特','academy','human',1.75,'墨绿长袍；尖顶女巫帽；紧盘发髻；方形眼镜',{garment:'robe',hair:'bun',prop:'witchhat',glasses:true,palette:['green','black','green','skin','black','gold','silver']});
row('snape','西弗勒斯·斯内普','哈利·波特','academy','human',1.86,'及肩黑直发；高领黑袍；一排银扣；长黑斗篷',{garment:'cape',hair:'long',prop:'wand',palette:['black','navy','black','pale','black','silver','green']});
row('luna','卢娜·洛夫古德','哈利·波特','sky','human',1.6,'浅金长发；彩色奇趣眼镜；蓝色学院披肩；杂志',{garment:'schoolrobe',hair:'long',prop:'book',glasses:true,palette:['navy','blue','pink','skin','blonde','gold','aqua']});
row('dobby','多比','哈利·波特','academy','elf',1.1,'大尖耳；长鼻；麻布枕套衣；一只彩袜',{garment:'sack',hair:'bald',palette:['tan','ivory','brown','tan','brown','gold','red']});
row('nearly-headless-nick','差点没头的尼克','哈利·波特','academy','human',1.9,'银蓝半透明剪影；高领荷叶边；贵族短上衣；羽毛帽',{locomotion:'air',garment:'doublet',hair:'curly',prop:'featherhat',palette:['silver','blue','ivory','pale','silver','silver','aqua']});
row('peeves','皮皮鬼','哈利·波特','academy','imp',1.3,'红紫恶作剧服；小丑帽；翘鼻与顽皮笑容；彩球',{locomotion:'air',garment:'doublet',hair:'short',prop:'jesterhat',palette:['purple','red','yellow','skin','black','gold','green']});
row('dementor','摄魂怪','哈利·波特','ghost','hood',2.4,'高瘦破边兜帽；面部藏在阴影中；细长双手；多片布摆',{locomotion:'air',garment:'robe',hair:'bald',palette:['black','navy','grey','grey','black','silver','aqua']});
row('hedwig','海德薇','哈利·波特','sky','owl',.85,'白色雪鸮；黑色细斑；金黄色眼睛；宽大圆翼',{locomotion:'air',palette:['white','ivory','grey','ivory','white','gold','yellow']});
row('buckbeak','巴克比克','哈利·波特','sky','hippogriff',1.85,'鹰头与羽胸；马身；宽大灰翼；前爪后蹄',{locomotion:'air',palette:['grey','ivory','silver','grey','grey','gold','blue']});
row('fawkes','福克斯','哈利·波特','sky','phoenix',1.4,'赤金火凤凰；长尾羽；冠羽；金色喙与爪',{locomotion:'air',palette:['red','orange','gold','red','red','gold','yellow']});
row('mandrake','曼德拉草','哈利·波特','forest','mandrake',.75,'树根婴脸；叶冠；细根手足；盆沿腰饰',{palette:['brown','green','tan','tan','brown','gold','green']});

row('jack-skellington','杰克·史凯灵顿','圣诞夜惊魂','ghost','skeleton',2.3,'细长骷髅；黑白条纹燕尾服；蝙蝠领结；黑眼窝',{garment:'tailcoat',hair:'bald',palette:['black','white','black','ivory','black','silver','white']});
row('sally','莎莉','圣诞夜惊魂','ghost','human',1.82,'蓝绿色皮肤；拼布连衣裙；红色长发；柔和缝线',{garment:'patchdress',hair:'long',palette:['yellow','wine','blue','aqua','ginger','gold','green']});
row('zero','零号幽灵犬','圣诞夜惊魂','ghost','ghost-dog',.9,'狗头白布灵体；长垂耳；发光南瓜鼻；飘动尾摆',{locomotion:'air',palette:['ivory','white','orange','ivory','white','gold','orange']});
row('oogie-boogie','乌基布基','圣诞夜惊魂','earth','sack-monster',2.2,'麻袋三角头；宽大袋状身体；侧缝线；短尖脚',{palette:['tan','brown','black','tan','brown','gold','green']});
row('halloween-mayor','万圣镇镇长','圣诞夜惊魂','ghost','cone-mayor',1.75,'锥形躯干；超高礼帽；双面圆脸；大领结与徽章',{garment:'suit',hair:'bald',prop:'tophat',palette:['grey','black','orange','pale','black','gold','orange']});

row('miguel','米格尔','寻梦环游记','ghost','child',1.42,'红色拉链帽衫；蓝牛仔裤；白色吉他；温暖圆脸',{garment:'hoodie',hair:'short',prop:'guitar',palette:['red','white','blue','tan','black','gold','ivory']});
row('hector','埃克托','寻梦环游记','ghost','skeleton',1.82,'瘦长骨架；破草帽；紫红外套；细胡须和吉他',{garment:'vest',hair:'short',prop:'guitar',hat:'strawhat',palette:['wine','brown','tan','ivory','brown','gold','purple']});
row('imelda','伊梅尔达','寻梦环游记','ghost','skeleton',1.72,'骷髅脸花纹；紫色长裙；高盘发髻；金色花耳坠',{garment:'dress',hair:'bun',palette:['purple','wine','black','ivory','black','gold','purple']});
row('dante','丹丹','寻梦环游记','forest','dog',.95,'墨西哥无毛犬；灰褐皮肤；超大尖耳；长粉舌',{palette:['grey','brown','pink','grey','grey','gold','pink']});
row('pepita','佩皮塔','寻梦环游记','sky','winged-cat',2.2,'大型绿豹；彩色羽翼；角与猫耳；蓝紫纹点',{locomotion:'air',palette:['green','aqua','purple','green','green','gold','orange']});
row('ernesto','埃内斯托','寻梦环游记','ghost','skeleton',1.98,'宽肩白色绣花演出服；大檐白帽；骷髅笑脸；白吉他',{garment:'suit',hair:'short',prop:'guitar',hat:'sombrero',palette:['white','ivory','gold','ivory','black','gold','white']});
row('mama-coco','太奶奶可可','寻梦环游记','ghost','elder',1.28,'低矮佝偻身形；粉色绣花罩衫；银白辫子；紫色披肩',{garment:'dress',hair:'braid',palette:['pink','purple','wine','tan','silver','gold','red']});

row('coraline','卡洛琳','鬼妈妈','ghost','child',1.35,'蓝色短发；黄色雨衣；蓝色雨靴；斜挎小包',{garment:'raincoat',hair:'bob',palette:['yellow','yellow','blue','pale','blue','gold','black']});
row('other-mother','另一位妈妈','鬼妈妈','ghost','spider-woman',2.25,'极细长身形；黑纽扣眼；黑白上衣；黑色高腰裙',{garment:'dress',hair:'bob',palette:['white','black','black','pale','black','silver','red']});
row('wybie','怀比','鬼妈妈','ghost','child',1.45,'弯背少年；黑色长雨衣；卷发；圆形护目镜',{garment:'raincoat',hair:'curly',glasses:true,palette:['black','grey','green','tan','black','silver','yellow']});
row('coraline-cat','黑猫','鬼妈妈','ghost','cat',.7,'瘦长黑猫；尖细耳；蓝色大眼；极长尾巴',{palette:['black','black','aqua','black','black','silver','blue']});

row('tanjiro','灶门炭治郎','鬼灭之刃','anime','human',1.65,'绿色黑格羽织；暗红乱发；额部旧印；花牌耳饰与背箱',{garment:'haori-check',hair:'messy',prop:'backbox',palette:['green','black','navy','skin','wine','gold','ivory']});
row('nezuko','灶门祢豆子','鬼灭之刃','anime','human',1.53,'粉色麻叶和服；黑色长羽织；橙色发尾；绿色竹筒',{garment:'kimono',hair:'long',prop:'bamboo',palette:['pink','black','wine','pale','black','gold','green']});
row('zenitsu','我妻善逸','鬼灭之刃','anime','human',1.64,'黄橙三角羽织；金色齐刘海；深色队服；白绑腿',{garment:'haori-tri',hair:'bowl',prop:'sheathed-sword',palette:['yellow','orange','navy','skin','blonde','gold','white']});
row('inosuke','嘴平伊之助','鬼灭之刃','anime','human',1.64,'立体野猪头套；上身肌肉；毛皮腰围；两把裹鞘刀',{garment:'furpants',hair:'messy',prop:'boarmask',palette:['tan','brown','navy','skin','black','silver','pink']});
row('giyu','富冈义勇','鬼灭之刃','anime','human',1.76,'左右不同纹样羽织；黑发后束；深色队服；腰侧鞘刀',{garment:'haori-split',hair:'pony',prop:'sheathed-sword',palette:['wine','green','navy','skin','black','gold','tan']});
row('rengoku','炼狱杏寿郎','鬼灭之刃','anime','human',1.77,'黄红火焰长发；白火焰披风；浓黑剑眉；红色腰鞘',{garment:'flamecape',hair:'flame',prop:'sheathed-sword',palette:['white','orange','navy','skin','yellow','gold','red']});
row('shinobu','胡蝶忍','鬼灭之刃','anime','human',1.51,'蝴蝶纹白羽织；紫色发梢；蝴蝶头饰；细长腰鞘',{garment:'butterfly-haori',hair:'bun',prop:'butterfly',palette:['white','pink','navy','pale','black','gold','purple']});
row('muzan','鬼舞辻无惨','鬼灭之刃','anime','human',1.79,'白色礼帽；黑色西装；白领红纹领带；微卷黑发',{garment:'suit',hair:'curly',prop:'fedora',palette:['black','white','black','pale','black','silver','red']});
row('akaza','猗窝座','鬼灭之刃','anime','human',1.73,'粉色刺短发；蓝色几何纹；紫色短马甲；宽白裤',{garment:'vest',hair:'spiky',palette:['wine','aqua','ivory','pale','pink','silver','blue']});
row('douma','童磨','鬼灭之刃','anime','human',1.87,'白色长发；高黑帽冠；红色高领袍；两把金折扇',{garment:'robe',hair:'long',prop:'fan',hat:'crown',palette:['red','black','brown','pale','silver','gold','red']});
row('kokushibo','黑死牟','鬼灭之刃','anime','human',1.9,'六目面纹；高黑马尾；紫黑格和服；腰侧长鞘',{garment:'haori-check',hair:'pony',prop:'sheathed-sword',palette:['purple','black','navy','pale','black','gold','red']});
row('tamayo','珠世','鬼灭之刃','anime','human',1.5,'墨绿深色花和服；低盘发髻；紫色宽腰带；药瓶',{garment:'kimono',hair:'bun',prop:'vial',palette:['black','green','purple','pale','black','gold','red']});
row('yushiro','愈史郎','鬼灭之刃','anime','human',1.57,'浅绿短发；深蓝和服；白色腰带；符纸',{garment:'kimono',hair:'short',prop:'paper',palette:['navy','blue','ivory','pale','green','gold','white']});

row('yuji','虎杖悠仁','咒术回战','anime','human',1.73,'粉色短刺发；红兜帽与深蓝队服；红色高帮鞋；宽松裤',{garment:'hoodie',hair:'spiky',palette:['navy','red','navy','skin','pink','gold','red']});
row('megumi','伏黑惠','咒术回战','anime','human',1.75,'放射状黑刺发；深色高领制服；脚边影犬纹；金色纽扣',{garment:'tunic',hair:'spiky',palette:['navy','black','navy','pale','black','gold','black']});
row('nobara','钉崎野蔷薇','咒术回战','anime','human',1.6,'橙棕齐肩发；深蓝短上衣百褶裙；小锤与皮腰包；黑袜靴',{garment:'skirtuniform',hair:'bob',prop:'hammer',palette:['navy','blue','navy','skin','ginger','gold','brown']});
row('gojo','五条悟','咒术回战','anime','human',1.93,'上扬白刺发；黑色眼罩；高领深色制服；修长身形',{garment:'tunic',hair:'spiky',prop:'blindfold',palette:['black','navy','black','pale','silver','silver','aqua']});
row('sukuna','两面宿傩','咒术回战','anime','human',1.83,'粉色上梳发；对称深色面纹；白黑和服；宽肩腰带',{garment:'kimono',hair:'spiky',palette:['ivory','black','navy','skin','pink','gold','black']});
row('mahito','真人','咒术回战','anime','human',1.79,'灰蓝长发；柔和缝线脸；黑色拼接上衣；宽白裤',{garment:'patchshirt',hair:'long',palette:['black','grey','ivory','pale','blue','silver','navy']});
row('jogo','漏瑚','咒术回战','earth','volcano',1.6,'火山口头顶；单只大眼；黄斑披肩；短粗手脚',{garment:'cape',hair:'bald',palette:['tan','yellow','brown','grey','brown','gold','orange']});
row('hanami','花御','咒术回战','forest','tree-human',2.15,'白色木质皮肤；双眼树枝；左右不对称肩；绿色腰布',{garment:'furpants',hair:'bald',palette:['ivory','brown','green','ivory','brown','gold','green']});
row('dagon','陀艮','咒术回战','ocean','octopus',1.55,'赤色章鱼头；圆润海生躯体；面须；短触腕',{locomotion:'water',palette:['red','orange','tan','red','red','gold','aqua']});
row('yuta','乙骨忧太','咒术回战','anime','human',1.78,'黑色偏分乱发；白色高领制服；黑长裤；背后长鞘',{garment:'tunic',hair:'messy',prop:'sheathed-sword',palette:['white','ivory','black','pale','black','silver','navy']});
row('rika','祈本里香','咒术回战','anime','hood',2.55,'宽大冠状头；白灰灵体；长双臂；垂坠尾摆无血腥',{locomotion:'air',garment:'robe',hair:'bald',prop:'crown',palette:['ivory','grey','white','pale','white','silver','aqua']});

row('kitaro','鬼太郎','鬼太郎','ghost','child',1.25,'一侧遮眼棕发；黄黑条纹背心；蓝衣短裤；木屐',{garment:'stripevest',hair:'side',palette:['blue','yellow','navy','skin','brown','gold','black']});
row('medama-oyaji','眼珠老爹','鬼太郎','ghost','eye',.5,'单个大眼球头；极细小身体；白色皮肤；茶碗底座',{palette:['ivory','white','red','ivory','white','gold','black']});
row('nezumi-otoko','鼠男','鬼太郎','ghost','hood',1.6,'灰褐兜帽；尖长鼠鼻；三根胡须；垂坠宽袍',{garment:'robe',hair:'bald',palette:['grey','tan','brown','tan','brown','gold','ivory']});
row('neko-musume','猫娘','鬼太郎','ghost','human',1.65,'紫红短发；红色蝴蝶结；红色连衣裙；白领与猫耳',{garment:'dress',hair:'bob',bow:true,palette:['red','wine','white','pale','wine','gold','pink']});
row('ittan-momen','一反木绵','鬼太郎','sky','cloth',2.0,'细长白布身体；红色双眼；侧边短布臂；波浪尾',{locomotion:'air',palette:['ivory','white','red','ivory','white','gold','red']});
row('nurikabe','涂壁','鬼太郎','earth','wall',2.5,'巨大圆角石墙身体；小圆眼；短石臂和脚；浅灰苔面',{palette:['grey','ivory','grey','grey','grey','gold','green']});

row('nie-xiaoqian','聂小倩','倩女幽魂','ghost','human',1.7,'白色飘纱长衣；极长黑发；银色发饰；飘带',{locomotion:'air',garment:'hanfu',hair:'long',palette:['ivory','white','silver','pale','black','silver','aqua']});
row('ning-caichen','宁采臣','倩女幽魂','ghost','human',1.74,'灰蓝书生长衫；布巾帽；背负竹书箱；油纸伞',{garment:'hanfu',hair:'bun',prop:'bookframe',hat:'scholar',palette:['blue','grey','brown','skin','black','gold','tan']});
row('yan-chixia','燕赤霞','倩女幽魂','ghost','human',1.85,'蓬乱浓须；棕红侠客袍；背剑箱；宽腰带',{garment:'hanfu',hair:'messy',beard:'long',prop:'swordcase',palette:['brown','wine','tan','skin','black','gold','red']});
row('tree-granny','树妖姥姥','倩女幽魂','forest','tree-human',2.15,'根状黑红高冠；墨色宽袖袍；木质手指；枝杈披肩',{garment:'robe',hair:'long',prop:'branchcrown',palette:['black','wine','purple','pale','black','gold','red']});
row('jiu-shu','九叔','僵尸先生','ghost','human',1.75,'黄色道袍；黑黄道冠；八卦胸纹；桃木剑与符纸',{garment:'taoist',hair:'short',prop:'wood-sword',hat:'taoist',palette:['yellow','black','orange','skin','black','gold','red']});
row('qiusheng','秋生','僵尸先生','ghost','human',1.73,'深蓝短衫；白色内领；短黑发；符纸袋',{garment:'tunic',hair:'short',prop:'paper',palette:['navy','ivory','black','skin','black','gold','yellow']});
row('wencai','文才','僵尸先生','ghost','human',1.62,'棕灰对襟短衫；齐刘海；宽松黑裤；糯米袋',{garment:'tunic',hair:'bowl',prop:'ricebag',palette:['brown','grey','black','skin','black','gold','ivory']});
row('ma-xiaoling','马小玲','我和僵尸有个约会','ghost','human',1.68,'长棕发；白色短套装与百褶裙；长靴；驱邪工具箱',{garment:'skirtuniform',hair:'long',prop:'case',palette:['white','ivory','black','skin','brown','gold','red']});
row('kuang-tianyou','况天佑','我和僵尸有个约会','ghost','human',1.8,'黑色短发；深色风衣；灰衬衫；项链与休闲长裤',{garment:'raincoat',hair:'short',palette:['black','grey','black','skin','black','silver','blue']});

const sourceRefs={
 '千与千寻':'https://www.ghibli.jp/works/chihiro/','龙猫':'https://www.ghibli.jp/works/totoro/','幽灵公主':'https://www.ghibli.jp/works/mononoke/','魔女宅急便':'https://www.ghibli.jp/works/majo/','哈尔的移动城堡':'https://www.ghibli.jp/works/howl/',
 '夏目友人帐':'https://www.natsume-anime.jp/character/','哈利·波特':'https://www.harrypotter.com/discover/characters','鬼灭之刃':'https://demonslayer-anime.com/hta/character/','咒术回战':'https://jujutsukaisen.jp/character/index_1st.php','鬼太郎':'https://www.toei-anim.co.jp/kitaro/character/',
 '寻梦环游记':'https://www.pixar.com/coco','圣诞夜惊魂':'https://movies.disney.com/the-nightmare-before-christmas','鬼妈妈':'https://www.laika.com/our-films/coraline',
 '倩女幽魂':'https://www.filmarchive.gov.hk/','僵尸先生':'https://www.filmarchive.gov.hk/','我和僵尸有个约会':'https://www.atv.com.hk/'
};
if(R.length!==100||new Set(R.map(x=>x.id)).size!==100)throw Error('The roster must contain exactly 100 identities');
const reviewed={totoro:['totoro030.jpg','totoro023.jpg','totoro044.jpg'],'totoro-small':['totoro019.jpg'],kodama:['mononoke008.jpg'],jiji:['majo014.jpg','majo025.jpg'],calcifer:['howl012.jpg'],'turnip-head':['howl010.jpg','howl035.jpg'],oshira:['chihiro048.jpg'],boh:['chihiro035.jpg','chihiro048.jpg'],yubaba:['chihiro017.jpg','chihiro028.jpg'],zeniba:['chihiro044.jpg'],kamaji:['chihiro013.jpg'],chihiro:['chihiro042.jpg','chihiro048.jpg'],howl:['howl014.jpg','howl005.jpg'],sophie:['howl010.jpg','howl025.jpg'],'forest-spirit':['mononoke010.jpg','mononoke026.jpg'],haku:['chihiro045.jpg'],catbus:['totoro044.jpg','totoro046.jpg'],yakul:['mononoke002.jpg'],kiki:['majo014.jpg','majo009.jpg'],ashitaka:['mononoke001.jpg','mononoke003.jpg'],san:['mononoke018.jpg','mononoke027.jpg'],lin:['chihiro024.jpg','chihiro028.jpg']};
let i=0;for(const r of R){r.region=({ghost:'ancient',earth:'underground'})[r.region]??r.region;r.reference=sourceRefs[r.source];r.matchingFeatures=[...r.features];r.referenceImages=(reviewed[r.id]??[]).map(x=>'https://www.ghibli.jp/gallery/'+x);r.referenceReview=r.form==='reuse'?'existing-component-review':r.referenceImages.length?'official-still-actually-viewed':'pending-image-review';r.role={sky:'空港与飞行游园嘉宾',ocean:'海国水景游园嘉宾',underground:'地心机关游园嘉宾',forest:'幻兽照料与森林游园嘉宾',academy:'学院引导与魔法游园嘉宾',ancient:'百鬼古都夜游嘉宾',anime:'结界主城演出嘉宾'}[r.region];r.referenceScope=['倩女幽魂','僵尸先生','我和僵尸有个约会'].includes(r.source)?'production archive; individual visual likeness still needs frame-specific review':'official franchise reference; individual source model is a new fan interpretation';r.status=r.form==='reuse'?'existing-source-reference':'roster-only-model-pending';if(r.form!=='reuse'){const pack=Math.floor(i++/10)+1;r.plannedAssetId='parade-cast-'+String(pack).padStart(2,'0');r.characterRoot='PARADE_'+r.id.replaceAll('-','_').toUpperCase()+'_ROOT';r.rig=r.characterRoot+'_RIG';r.clips=Object.fromEntries(['idle','walk','greet','parade'].map(c=>[c,r.id+'__'+c]));}}
const readyPath=path.join(out,'ready-batches.json');if(fs.existsSync(readyPath)){for(const batch of JSON.parse(fs.readFileSync(readyPath)).batches??[])for(const r of R)if(batch.characterIds.includes(r.id)){r.assetId=batch.id;r.artLayout=batch.layout;r.status='source-reviewed-user-unapproved';}}
const river=R.find(r=>r.id==='river-spirit');river.referenceImages=['https://static.wikia.nocookie.net/studio-ghibli/images/d/db/River_spirit_thankful.png/revision/latest?cb=20200923154720'];river.referenceReview='actual-film-still-viewed-third-party-host';river.referenceScope='Actual film still from Spirited Away, hosted by a fan reference wiki; not falsely claimed as an official image host.';
const kimetsuFigures=[
 {id:'rengoku',url:'https://images.goodsmile.info/cgm/images/product/20211026/11940/91462/large/161739026ed48faa2245ac1df4edb523.jpg'},
 {id:'giyu',url:'https://images.goodsmile.info/cgm/images/product/20210922/11821/90295/large/6b4c964aa6112f80daeaa1fb6a1c4d83.jpg'},
 {id:'shinobu',url:'https://images.goodsmile.info/cgm/images/product/20210921/11818/90272/large/1aaaae09a001646b605eb534a0c0aaf3.jpg'},
 {id:'zenitsu',url:'https://images.goodsmile.info/cgm/images/product/20210524/11265/85238/large/81a2a8fa919aaab1787807a5f3867637.jpg'},
 {id:'inosuke',url:'https://images.goodsmile.info/cgm/images/product/20210524/11266/85241/large/6a10b1123cfae507f6b34d861ee31823.jpg'},
 {id:'nezuko',url:'https://images.goodsmile.info/cgm/images/product/20210205/10776/80782/large/cbbef62c7dd36646b527b1afc45dacee.jpg'},
 {id:'tanjiro',url:'https://images.goodsmile.info/cgm/images/product/20201215/10567/78805/large/85e0129a54c4baf75aba24a2acc5cad3.jpg'}
];
for(const ref of kimetsuFigures){const r=R.find(r=>r.id===ref.id);r.referenceImages=[ref.url];if(ref.id!=='rengoku')r.referenceImages.push('https://demonslayer-anime.com/hta/assets/img/chara/img_chara_'+(ref.id==='zenitsu'?'zennitsu':ref.id)+'.jpg');r.referenceReview='official-frame-and-licensed-manufacturer-reference-actually-viewed';r.referenceScope='Original anime frame and actual official Good Smile product photograph inspected for costume and anatomy. Newly authored fan geometry, no downloaded character meshes or reference image projection.';}
for(const id of ['muzan','akaza','douma','kokushibo','tamayo','yushiro']){const r=R.find(r=>r.id===id);r.referenceImages=[['tamayo','yushiro'].includes(id)?'https://demonslayer-anime.com/hta/assets/img/chara/img_chara_'+id+'.jpg':'https://kimetsu.com/anime/mugenjyohen_movie/assets_1st/img/chara/img_chara_'+(id==='douma'?'doma':id)+'.jpg'];r.referenceReview='official-anime-frame-actually-viewed';r.referenceScope='Actual official anime frame inspected; individually authored three-dimensional fan rendition, user likeness approval pending.';}
R.find(r=>r.id==='muzan').referenceImages.push('https://tamashiiweb.com/images/item/item_0000013941_MwzV15qs_01.jpg');
R.find(r=>r.id==='akaza').referenceImages.push('https://www.goodsmile.com/gsc-webrevo-sdk-storage-prd/product/image/34493/bpYDLHByqiRKs8g1r6EhaASP3dQtxveX.jpg');
R.find(r=>r.id==='douma').referenceImages.push('https://kimetsu.com/anime/goods/SYS/CONTENTS/goods_12056_main');
R.find(r=>r.id==='douma').matchingFeatures=['白色长发与彩色瞳孔','黑金低冠','红色黑领上衣与白色褶裤','两把金折扇'];
for(const [id,index]of [['yuji',1],['megumi',2],['nobara',3],['gojo',4],['sukuna',5],['mahito',22]]){const r=R.find(r=>r.id===id);r.referenceImages=['https://jujutsukaisen.jp/images/chara_detail'+index+'.png'];r.referenceReview='official-fullbody-character-art-actually-viewed';r.referenceScope='Actual official full-body original character illustration inspected for proportions, hairstyle, costume and identity props. Original fan meshes, not exact original film geometry.';}
const yuta=R.find(r=>r.id==='yuta');yuta.referenceImages=['https://jujutsukaisen-movie.jp/assets/img/character/yuta_main.png'];yuta.referenceReview='official-fullbody-character-art-actually-viewed';yuta.referenceScope='Actual official Jujutsu Kaisen 0 full-body illustration inspected; newly modeled fan geometry, no source image projection.';
R.find(r=>r.id==='mahito').matchingFeatures=['灰蓝长发与侧束','平和表情与装饰缝线','黑色拼接短袖上衣','深色长裤与白鞋'];
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'roster.json'),JSON.stringify({schemaVersion:1,total:100,plannedNew:97,reused:3,hasGenericGhosts:false,modelStatusScope:'This subtask records its own ready-batches only. Full-world ready identities are aggregated by world.paradeCast from all active providers.',notes:'Named fan cast for the user requested friendly Halloween parade. First-pass models require visual likeness review. Shared rig authoring does not mean identical meshes.',characters:R},null,2)+'\n');
console.log(JSON.stringify({characters:R.length,newCharacters:i,plannedPacks:new Set(R.map(r=>r.plannedAssetId).filter(Boolean)).size,reused:R.filter(r=>r.form==='reuse').map(r=>r.id),referencesActuallyViewed:Object.keys(reviewed).length}));
