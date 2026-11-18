# 内置实拍片段

`bout.mp4` 来自 **Arm Wrestling with 2/6 B-Roll**，拍摄于 2024 年 7 月 25 日美国北卡罗来纳州 Camp Lejeune。画面记录一场腕力活动中的两位实际对抗者。左侧穿橄榄色上衣，右侧穿黑色上衣，背景有人。片段由原始素材剪辑、缩放和静音，保留原始时序。该片段没有光学运动捕捉、测力、肌电或标定数据。

**署名**：U.S. Marine Corps video by Lance Cpl. Alexander Peterson, 2nd Marine Division, via DVIDS. VIRIN 240725-M-FL591-1001, video ID 931850.

[原始作品与 PUBLIC DOMAIN 标注](https://www.dvidshub.net/video/931850/arm-wrestling-with-2-6-b-roll) · [DVIDS 使用说明](https://www.dvidshub.net/about/copyright)

The appearance of U.S. Department of War (DoW) visual information does not imply or constitute DoW endorsement.

该署名、来源说明与非背书声明应随片段一同保留。片段仅作为研究工作台里的真实视频样本使用。作品页标示美国公有领域，所摄个人及第三方标识的其他权利仍适用。仓库软件许可证仅覆盖相应代码。

## 截取与复核

从 DVIDS 公开嵌入播放器中的原始 MP4 截取。原始分辨率 1920 × 1080，原始帧率 30000/1001，时长 165.532033 秒。

```sh
curl -fL 'https://d34w7g4gy10iej.cloudfront.net/video/2407/DOD_110465918/DOD_110465918.mp4' -o source.mp4
ffmpeg -ss 154.5 -i source.mp4 -t 9.9 -map 0:v:0 -an -vf scale=960:540 -c:v libx264 -preset fast -crf 23 -pix_fmt yuv420p -movflags +faststart bout.mp4
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=duration,r_frame_rate,nb_read_frames,width,height -of json bout.mp4
```

发布样本 SHA-256 为 `b8be524ab2b36a466e9eba0eea1c2254888939a42ef0b50f3184146c0758b078`。FFprobe 实际解码 296 帧，960 × 540，30000/1001 fps，时长 9.876533 秒。不同 FFmpeg 版本重编码后的文件摘要可能不同。

抽查了原始视频中的连续镜头和双方运动过程。手部相互遮挡，部分时刻摄影机移动，桌面标定点并非持续可见。两人时序轨迹和关节深度都需要由分析程序另行估计。
