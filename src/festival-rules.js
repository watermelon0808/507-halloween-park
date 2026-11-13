const groundPoint = (x, z) => ({ x, y: 0, z });

function ride(id, name, x, z, seats, duration, description, intensity) {
  return {
    name, position: groundPoint(x, z), boarding: groundPoint(x, z + 14),
    ticket: { id: `${id}-guide`, name: `${name}检票员`, position: groundPoint(x + 3, z + 14) },
    district: 'highland', seats, duration, period: 1, description, intensity,
  };
}

export const FESTIVAL_RIDES = Object.freeze({
  pendulum: ride('pendulum', '夜魇大摆锤', -81, -144, 8, 24, '摆幅逐渐放大，冲过最低点后升上夜空，最后制动回站。', '刺激'),
  carpet: ride('carpet', '星纹魔毯', -28, -144, 8, 30, '乘魔毯平移升降，体验一圈起伏飞行。', '适中'),
  octopus: ride('octopus', '深海章鱼', 28, -144, 8, 30, '八条触腕带着座舱旋转，各自上下起伏。', '适中'),
  jets: ride('jets', '幽灵喷气机', 81, -144, 8, 32, '驾驶小飞机绕塔盘旋，沿倾斜航线升高。', '适中'),
  tower: ride('tower', '星雾观景塔', -81, -196, 8, 28, '观景舱升至塔顶，一边旋转一边俯瞰全园，可随时提前结束。', '轻柔'),
  balloon: ride('balloon', '月光热气球', -28, -196, 6, 28, '站上吊篮，随热气球漂升，在风中轻轻摆动，可随时提前结束。', '轻柔'),
  ghostcar: ride('ghostcar', '幽灵探险车', 28, -196, 4, 40, '乘探险车穿过幽灵画廊，转弯寻找灯后的秘密。', '适中'),
  glider: ride('glider', '夜翼滑翔', 81, -196, 6, 24, '吊座沿空中滑索掠过灯阵，在弯道中侧倾。', '刺激'),
});
