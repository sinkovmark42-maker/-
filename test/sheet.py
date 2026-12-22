import sys
from PIL import Image
d,out,*l=sys.argv[1:]; im=[Image.open(f'{d}/{x}.jpg') for x in l]; w,h=im[0].size; r=(len(im)+1)//2; o=Image.new('RGB',(w*2,h*r))
for i,x in enumerate(im): o.paste(x,((i%2)*w,(i//2)*h))
o.save(f'{d}/{out}.jpg',quality=88)
