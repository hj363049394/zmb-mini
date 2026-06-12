# 装修验收小程序 - 32项核心必检项参考图生成脚本
# 使用 System.Drawing 生成信息图风格的JPG参考图

Add-Type -AssemblyName System.Drawing

# 输出目录
$outputDir = "f:\trae_projects\zmb_mini\miniprogram\images\reference"

# 确保目录存在
if (!(Test-Path $outputDir)) {
    New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
}

# 图片尺寸
$width = 800
$height = 600

# 工种配色方案
$craftColors = @{
    "水电" = "#3498db"
    "防水" = "#2980b9"
    "瓦工" = "#e67e22"
    "木工" = "#8e44ad"
    "油漆" = "#27ae60"
    "安装" = "#d35400"
}

# 验收项数据定义
$inspectionItems = @(
    # 水电 (8项)
    @{ id = "sd_01"; craft = "水电"; name = "冷热水管间距"; standard = "间距 >= 15cm"; desc1 = "标准示意：冷热水管平行铺设，保持15cm以上安全距离"; desc2 = "错误对比：间距过小导致热水管热量传递至冷水管"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "sd_02"; craft = "水电"; name = "打压测试"; standard = "0.8MPa 持压30分钟"; desc1 = "压力表读数：打压至0.8MPa后观察指针是否稳定"; desc2 = "测试流程：关闭所有出水口，连接打压泵进行测试"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "sd_05"; craft = "水电"; name = "下水管存水弯"; standard = "必须安装存水弯"; desc1 = "P型存水弯：适用于墙排式安装，水封高度5-10cm"; desc2 = "S型存水弯：适用于地排式安装，有效阻隔臭气返溢"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "sd_06"; craft = "水电"; name = "强弱电间距"; standard = "间距 >= 30cm"; desc1 = "标准间距：强电管与弱电线管平行距离保持30cm以上"; desc2 = "交叉屏蔽：交叉处需包裹锡箔纸屏蔽电磁干扰"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "sd_10"; craft = "水电"; name = "漏电保护器"; standard = "正确安装并测试"; desc1 = "配电箱内部：漏保应安装在总开关后各分路前端"; desc2 = "测试按钮：每月按测试按钮一次，确认跳闸正常"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "sd_11"; craft = "水电"; name = "接地线连接"; standard = "可靠接地"; desc1 = "插座接地：三孔插座必须连接黄绿双色接地线"; desc2 = "检测仪测试：使用验电器检测接地是否有效连通"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "sd_13"; craft = "水电"; name = "等电位连接"; standard = "端子箱联结到位"; desc1 = "端子箱：卫生间内等电位端子箱位置明显易操作"; desc2 = "联结做法：金属管道、龙骨均需与端子箱电气联结"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "sd_14"; craft = "水电"; name = "水电点位与设计图一致"; standard = "偏差 <= 10mm"; desc1 = "现场定位：使用激光水平仪复核点位坐标位置"; desc2 = "图纸对照：逐一核对开关插座位置与施工图是否一致"; sub1 = "标准做法"; sub2 = "注意事项" },

    # 防水 (7项)
    @{ id = "fs_01"; craft = "防水"; name = "闭水试验"; standard = "48小时无渗漏"; desc1 = "蓄水状态：蓄水深度达标后用沙袋封闭排水口"; desc2 = "楼下检查：48h后到楼下观察天花板是否有水印渗漏"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "fs_02"; craft = "防水"; name = "蓄水深度"; standard = "深度 >= 3cm"; desc1 = "深度测量：使用直尺多点测量水面到地面的高度"; desc2 = "水位标记：在墙面标记初始水位线以便观察变化"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "fs_03"; craft = "防水"; name = "卫生间墙面防水"; standard = "上翻高度 >= 30cm"; desc1 = "墙面防水：淋浴区外墙面防水涂料上翻至少30cm"; desc2 = "高度测量：从完成地面起算，测量防水层上沿高度"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "fs_04"; craft = "防水"; name = "淋浴区防水"; standard = "高度 >= 1.8m"; desc1 = "淋浴区防水：淋浴范围内墙面防水需做到顶或>=1.8m"; desc2 = "高度标注：在墙面明确标注防水层实际涂刷范围"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "fs_05"; craft = "防水"; name = "防水层涂刷"; standard = "均匀无漏刷"; desc1 = "涂刷效果：防水涂料厚度均匀，无明显透底漏刷区域"; desc2 = "角落处理：阴阳角、管根处需做圆弧倒角并加强涂刷"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "fs_07"; craft = "防水"; name = "门槛石防水"; standard = "止水墩+防水层"; desc1 = "门槛防水：门槛石下方浇筑混凝土止水墩阻断渗水路径"; desc2 = "截面示意：防水层需延伸覆盖门槛石下方及两侧墙面"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "fs_08"; craft = "防水"; name = "管根防水加强"; standard = "附加防水层"; desc1 = "管根处理：管道根部清理干净后涂刷密封胶再刷防水"; desc2 = "附加层：管根周围500mm范围内增设一道防水加强层"; sub1 = "标准做法"; sub2 = "注意事项" },

    # 瓦工 (4项)
    @{ id = "wg_01"; craft = "瓦工"; name = "墙砖空鼓率"; standard = "空鼓率 <= 5%"; desc1 = "空鼓锤检测：用空鼓锤逐块敲击瓷砖听声音判断空鼓"; desc2 = "敲击位置：重点检查四角和中心点，记录空鼓面积比例"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "wg_02"; craft = "瓦工"; name = "地砖空鼓率"; standard = "空鼓率 <= 3%"; desc1 = "地砖检测：地砖空鼓率要求更严格，需全数检查"; desc2 = "空鼓标记：发现空鼓砖用粉笔圈出，统计占比是否超标"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "wg_03"; craft = "瓦工"; name = "地漏处排水"; standard = "排水顺畅无积水"; desc1 = "泼水测试：向地漏周围泼水观察水流方向和速度"; desc2 = "坡度方向：地面坡度应均匀朝向地漏，不得有反向坡度"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "wg_04"; craft = "瓦工"; name = "地漏位于最低点"; standard = "地漏为最低点"; desc1 = "地漏位置：地漏应安装在地面最低处形成汇水中心"; desc2 = "坡度检测：使用靠尺和塞尺检查四周坡度是否合格"; sub1 = "标准做法"; sub2 = "注意事项" },

    # 木工 (3项)
    @{ id = "mg_01"; craft = "木工"; name = "石膏板V型缝"; standard = "V型槽3-5mm深"; desc1 = "V型槽：石膏板接缝处开出V型槽便于嵌缝处理"; desc2 = "填缝处理：V型槽内填充嵌缝石膏后再贴网格布"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "mg_02"; craft = "木工"; name = "吊顶转角7字板"; standard = "整板L型过渡"; desc1 = "L型裁切：转角处石膏板裁成整体L形避免接缝在角上"; desc2 = "转角效果：7字板可有效防止转角处因应力开裂"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "mg_04"; craft = "木工"; name = "吊顶牢固性"; standard = "无松动无异响"; desc1 = "龙骨结构：主副龙骨间距符合规范，吊杆固定牢靠"; desc2 = "连接件：检查自攻螺丝、连接件是否紧固无脱落"; sub1 = "标准做法"; sub2 = "注意事项" },

    # 油漆 (5项)
    @{ id = "yq_01"; craft = "油漆"; name = "墙面网格布"; standard = "满铺无遗漏"; desc1 = "挂网施工：新建墙体和接缝处满铺耐碱网格布"; desc2 = "接缝处：石膏板接缝、新旧墙交接处双层网格布加强"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "yq_02"; craft = "油漆"; name = "阴阳角条"; standard = "顺直无弯曲"; desc1 = "阳角条：使用PVC阳角条保护墙角，确保线条笔直"; desc2 = "阴角条：阴角处使用专用阴角条使角度规整美观"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "yq_05"; craft = "油漆"; name = "底漆+面漆"; standard = "底漆1遍+面漆2遍"; desc1 = "底漆涂刷：先刷一遍底漆封闭基层，增强附着力"; desc2 = "面漆完成：底漆干透后刷两遍面漆，间隔4小时以上"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "yq_08"; craft = "油漆"; name = "墙面无开裂"; standard = "目视无裂缝"; desc1 = "墙面检查：在充足光线下近距离观察墙面有无裂纹"; desc2 = "接缝检查：重点检查石膏板接缝、门窗洞口周边"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "yq_09"; craft = "油漆"; name = "墙面无起皮脱落"; standard = "涂层牢固完好"; desc1 = "涂层检查：观察墙面有无鼓泡、起皮、粉化现象"; desc2 = "手摸检测：用手轻摸墙面检查涂层是否牢固不脱落"; sub1 = "标准做法"; sub2 = "注意事项" },

    # 安装 (5项)
    @{ id = "az_01"; craft = "安装"; name = "成品保护"; standard = "保护到位无损伤"; desc1 = "地面保护：瓷砖地板铺保护膜防止划伤和污染"; desc2 = "柜体保护：定制柜门用珍珠棉包裹防磕碰变形"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "az_03"; craft = "安装"; name = "五金件调试"; standard = "开合顺畅无异响"; desc1 = "铰链调试：调整柜门铰链使门缝均匀，开合流畅"; desc2 = "抽屉滑轨：抽屉推拉顺滑，缓冲功能正常工作"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "az_05"; craft = "安装"; name = "水路无渗漏"; standard = "接头无滴水"; desc1 = "接头检查：打开水龙头后检查各水管接口有无渗漏"; desc2 = "纸巾检测：用干燥纸巾擦拭接头处确认无水渍渗出"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "az_06"; craft = "安装"; name = "电路通电正常"; standard = "全部通电正常"; desc1 = "插座测试：使用验电器检测每个插座相位和通电状态"; desc2 = "灯具测试：逐一开启所有灯具检查亮灭是否正常"; sub1 = "标准做法"; sub2 = "注意事项" },
    @{ id = "az_07"; craft = "安装"; name = "排水通畅"; standard = "排水迅速无堵塞"; desc1 = "水盆排水：打开水盆龙头满水后拔塞检查排水速度"; desc2 = "地漏排水：向地漏大量倒水测试排水是否通畅无返水"; sub1 = "标准做法"; sub2 = "注意事项" }
)

# 绘制单张参考图
function New-ReferenceImage {
    param(
        [string]$ItemId,
        [string]$Craft,
        [string]$Name,
        [string]$Standard,
        [string]$Description,
        [string]$SubTitle,
        [int]$ImageNumber,
        [string]$OutputPath
    )

    # 创建Bitmap
    $bitmap = New-Object System.Drawing.Bitmap($width, $height)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

    # 获取工种颜色
    $topBarColorHex = $craftColors[$Craft]
    $topBarColor = [System.Drawing.ColorTranslator]::FromHtml($topBarColorHex)

    # 背景 - 浅灰白色
    $bgColor = [System.Drawing.Color]::FromArgb(248, 248, 250)
    $graphics.Clear($bgColor)

    # ===== 顶部彩色条带 (60px) =====
    $topBarRect = New-Object System.Drawing.Rectangle(0, 0, $width, 60)
    $topBarBrush = New-Object System.Drawing.SolidBrush($topBarColor)
    $graphics.FillRectangle($topBarBrush, $topBarRect)

    # 工种名称文字
    $craftFont = New-Object System.Drawing.Font("Microsoft YaHei", 20, [System.Drawing.FontStyle]::Bold)
    $craftBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $craftSizeF = $graphics.MeasureString($Craft, $craftFont)
    $craftW = $craftSizeF.Width
    $craftH = $craftSizeF.Height
    $craftX = [int](($width - $craftW) / 2)
    $craftY = 16
    $graphics.DrawString($Craft, $craftFont, $craftBrush, $craftX, $craftY)

    # ===== 验收项名称 (大字居中) =====
    $titleFont = New-Object System.Drawing.Font("Microsoft YaHei", 36, [System.Drawing.FontStyle]::Bold)
    $titleBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(44, 62, 80))
    $titleSizeF = $graphics.MeasureString($Name, $titleFont)
    $titleW = $titleSizeF.Width
    $titleH = $titleSizeF.Height
    $titleX = [int](($width - $titleW) / 2)
    $titleY = 90
    $graphics.DrawString($Name, $titleFont, $titleBrush, $titleX, $titleY)

    # 项目ID标签
    $idFont = New-Object System.Drawing.Font("Microsoft YaHei", 14, [System.Drawing.FontStyle]::Regular)
    $idBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(127, 140, 141))
    $idText = "编号: $ItemId"
    $idSizeF = $graphics.MeasureString($idText, $idFont)
    $idW = $idSizeF.Width
    $idX = [int](($width - $idW) / 2)
    $idY = $titleY + [int]$titleH + 8
    $graphics.DrawString($idText, $idFont, $idBrush, $idX, $idY)

    # ===== 标准值/要求卡片 =====
    $cardX = 80
    $cardY = 190
    $cardWidth = $width - 160
    $cardHeight = 100

    # 卡片背景
    $cardBackColor = [System.Drawing.Color]::FromArgb(255, 253, 240)
    $cardBackBrush = New-Object System.Drawing.SolidBrush($cardBackColor)
    $cardBorderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(230, 126, 34), 2)
    $cardRect = New-Object System.Drawing.Rectangle($cardX, $cardY, $cardWidth, $cardHeight)
    $graphics.FillRectangle($cardBackBrush, $cardRect)
    $graphics.DrawRectangle($cardBorderPen, $cardRect)

    # 星标图标文字
    $starFont = New-Object System.Drawing.Font("Microsoft YaHei", 18, [System.Drawing.FontStyle]::Bold)
    $starBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 126, 34))
    $graphics.DrawString("[*]", $starFont, $starBrush, $cardX + 20, $cardY + 18)

    # 标准值标题
    $stdLabelFont = New-Object System.Drawing.Font("Microsoft YaHei", 16, [System.Drawing.FontStyle]::Bold)
    $stdLabelBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(230, 126, 34))
    $graphics.DrawString("标准要求", $stdLabelFont, $stdLabelBrush, $cardX + 70, $cardY + 18)

    # 标准值内容
    $stdValueFont = New-Object System.Drawing.Font("Microsoft YaHei", 26, [System.Drawing.FontStyle]::Bold)
    $stdValueBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(192, 57, 43))
    $stdSizeF = $graphics.MeasureString($Standard, $stdValueFont)
    $stdW = $stdSizeF.Width
    $stdX = [int]$cardX + [int](($cardWidth - $stdW) / 2)
    $stdY = $cardY + 55
    $graphics.DrawString($Standard, $stdValueFont, $stdValueBrush, $stdX, $stdY)

    # ===== 说明文字区域 =====
    $descY = 320

    # 副标题
    $subFont = New-Object System.Drawing.Font("Microsoft YaHei", 18, [System.Drawing.FontStyle]::Bold)
    $subBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(52, 73, 94))
    $subText = "图${ImageNumber}：$SubTitle"
    $subSizeF = $graphics.MeasureString($subText, $subFont)
    $subW = $subSizeF.Width
    $subX = [int](($width - $subW) / 2)
    $graphics.DrawString($subText, $subFont, $subBrush, $subX, $descY)

    # 说明内容（自动换行）
    $descFont = New-Object System.Drawing.Font("Microsoft YaHei", 17, [System.Drawing.FontStyle]::Regular)
    $descBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(127, 140, 141))

    # 使用 StringFormat 实现文字换行
    $stringFormat = New-Object System.Drawing.StringFormat
    $stringFormat.Alignment = [System.Drawing.StringAlignment]::Center
    $stringFormat.LineAlignment = [System.Drawing.StringAlignment]::Center

    $descRect = New-Object System.Drawing.RectangleF(60, $descY + 40, $width - 120, 150)
    $graphics.DrawString($Description, $descFont, $descBrush, $descRect, $stringFormat)

    # ===== 图标装饰区域 =====
    $iconY = 480

    # 绘制一个简单的示意框
    $iconBoxX = 200
    $iconBoxY = $iconY
    $iconBoxWidth = 400
    $iconBoxHeight = 50

    $iconBorderColor = [System.Drawing.Color]::FromArgb(189, 195, 199)
    $iconBorderPen = New-Object System.Drawing.Pen($iconBorderColor, 1)
    $iconBackColor2 = [System.Drawing.Color]::FromArgb(250, 250, 252)
    $iconBackBrush2 = New-Object System.Drawing.SolidBrush($iconBackColor2)
    $iconBoxRect = New-Object System.Drawing.Rectangle($iconBoxX, $iconBoxY, $iconBoxWidth, $iconBoxHeight)
    $graphics.FillRectangle($iconBackBrush2, $iconBoxRect)
    $graphics.DrawRectangle($iconBorderPen, $iconBoxRect)

    # 示意文字
    $iconFont = New-Object System.Drawing.Font("Microsoft YaHei", 14, [System.Drawing.FontStyle]::Regular)
    $iconBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(149, 165, 166))

    if ($ImageNumber -eq 1) {
        $iconText = "[ 标准示意图 - 请参照现场实际情况 ]"
    } else {
        $iconText = "[ 注意事项 - 重点检查此项目 ]"
    }
    $iconSizeF = $graphics.MeasureString($iconText, $iconFont)
    $iconTW = $iconSizeF.Width
    $iconTH = $iconSizeF.Height
    $iconTextX = $iconBoxX + [int](($iconBoxWidth - $iconTW) / 2)
    $iconTextY = $iconBoxY + [int](($iconBoxHeight - $iconTH) / 2)
    $graphics.DrawString($iconText, $iconFont, $iconBrush, $iconTextX, $iconTextY)

    # ===== 底部标签 =====
    $tagY = 550

    # 核心必检标签（红色）
    $coreTagText = "核心必检"
    $coreTagFont = New-Object System.Drawing.Font("Microsoft YaHei", 13, [System.Drawing.FontStyle]::Bold)
    $coreTagBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $coreTagBackColor = [System.Drawing.Color]::FromArgb(231, 76, 60)
    $coreTagBackBrush = New-Object System.Drawing.SolidBrush($coreTagBackColor)
    $coreTagSizeF = $graphics.MeasureString($coreTagText, $coreTagFont)
    $coreTagW = $coreTagSizeF.Width
    $coreTagH = $coreTagSizeF.Height
    $coreTagPadding = 12
    $coreTagWidth = [int]$coreTagW + $coreTagPadding * 2
    $coreTagHeight = [int]$coreTagH + 8
    $coreTagX = $width - $coreTagWidth - 130
    $coreTagRect = New-Object System.Drawing.Rectangle($coreTagX, $tagY, $coreTagWidth, $coreTagHeight)
    $graphics.FillRectangle($coreTagBackBrush, $coreTagRect)
    $graphics.DrawString($coreTagText, $coreTagFont, $coreTagBrush, $coreTagX + $coreTagPadding, $tagY + 4)

    # 工种标签
    $craftTagText = $Craft
    $craftTagFont = New-Object System.Drawing.Font("Microsoft YaHei", 13, [System.Drawing.FontStyle]::Bold)
    $craftTagBackColor = $topBarColor
    $craftTagBackBrush = New-Object System.Drawing.SolidBrush($craftTagBackColor)
    $craftTagSizeF = $graphics.MeasureString($craftTagText, $craftTagFont)
    $craftTagW = $craftTagSizeF.Width
    $craftTagPadding = 12
    $craftTagWidth = [int]$craftTagW + $craftTagPadding * 2
    $craftTagHeight = [int]$coreTagH + 8
    $craftTagX = $width - $craftTagWidth - 20
    $craftTagRect = New-Object System.Drawing.Rectangle($craftTagX, $tagY, $craftTagWidth, $craftTagHeight)
    $graphics.FillRectangle($craftTagBackBrush, $craftTagRect)
    $graphics.DrawString($craftTagText, $craftTagFont, $coreTagBrush, $craftTagX + $craftTagPadding, $tagY + 4)

    # 序号标签
    $numTagText = "${ItemId}_${ImageNumber}"
    $numTagFont = New-Object System.Drawing.Font("Microsoft YaHei", 11, [System.Drawing.FontStyle]::Regular)
    $numTagBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(189, 195, 199))
    $graphics.DrawString($numTagText, $numTagFont, $numTagBrush, 20, $tagY + 4)

    # 保存图片
    $qualityEncoder = [System.Drawing.Imaging.Encoder]::Quality
    $encoderParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $encoderParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter($qualityEncoder, 90L)
    $jpegCodecInfo = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
    $bitmap.Save($OutputPath, $jpegCodecInfo, $encoderParams)

    # 清理资源
    $graphics.Dispose()
    $bitmap.Dispose()

    Write-Host "OK: $OutputPath" -ForegroundColor Green
}

# 主程序：生成所有图片
Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "装修验收小程序 - 参考图生成器" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

$totalCount = 0
$successCount = 0

foreach ($item in $inspectionItems) {
    # 生成图1
    $fileName1 = "$($item.id)_1.jpg"
    $outputPath1 = Join-Path $outputDir $fileName1
    try {
        New-ReferenceImage -ItemId $item.id `
            -Craft $item.craft `
            -Name $item.name `
            -Standard $item.standard `
            -Description $item.desc1 `
            -SubTitle $item.sub1 `
            -ImageNumber 1 `
            -OutputPath $outputPath1
        $successCount++
    } catch {
        Write-Host "FAIL: $fileName1 - $_" -ForegroundColor Red
    }
    $totalCount++

    # 生成图2
    $fileName2 = "$($item.id)_2.jpg"
    $outputPath2 = Join-Path $outputDir $fileName2
    try {
        New-ReferenceImage -ItemId $item.id `
            -Craft $item.craft `
            -Name $item.name `
            -Standard $item.standard `
            -Description $item.desc2 `
            -SubTitle $item.sub2 `
            -ImageNumber 2 `
            -OutputPath $outputPath2
        $successCount++
    } catch {
        Write-Host "FAIL: $fileName2 - $_" -ForegroundColor Red
    }
    $totalCount++
}

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "Done!" -ForegroundColor Cyan
Write-Host "Total: $totalCount | Success: $successCount | Fail: $($totalCount - $successCount)" -ForegroundColor Cyan
Write-Host "Output: $outputDir" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan
